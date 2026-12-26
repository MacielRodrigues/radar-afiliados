const VERSION = "1.2.1";
const CHAT_ID = "-1005761750533";

async function testarTelegram(env) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error("Token do Telegram ausente");
  }

  const resposta = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getChatMember`,
    {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        user_id: Number(env.TELEGRAM_BOT_TOKEN.split(":")[0])
      })
    }
  );

  const dados = await resposta.json();

  return resposta.ok &&
    dados.ok === true &&
    dados.result?.status === "administrator" &&
    dados.result.can_post_messages === true;
}

async function executarRadar(env) {
  let telegram = false;

  try {
    telegram = await testarTelegram(env);
  } catch {
    console.log("Falha na verificacao do Telegram");
  }

  const resultado = {
    robo: "Radar Afiliados",
    versao: VERSION,
    status: telegram ? "teste_aprovado" : "teste_reprovado",
    horario: new Date().toISOString(),
    telegram,
    divulgacoes: 0,
    vendas: 0,
    modo: "teste"
  };

  console.log(JSON.stringify(resultado));
  return resultado;
}

const chaveAdmin = env => env.RADAR_ADMIN ?? env.Radar_admin_key ?? env.RADAR_ADMIN_KEY;
const ativo = env => env.PUBLICAR === "true" && !!env.TELEGRAM_BOT_TOKEN && !!chaveAdmin(env);

function oferta(body) {
  const titulo = body.titulo.trim();
  const url = new URL(body.link);
  const horario = Date.parse(body.horario);
  if (!titulo || titulo.length > 240 || /[\r\n]/.test(titulo) ||
      url.protocol !== "https:" || url.username || url.password ||
      url.href.length > 1500 || !Number.isFinite(horario)) throw Error();
  return [titulo, url.href, horario];
}

export class Fila {
  constructor(ctx, env) {
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ofertas(
      id INTEGER PRIMARY KEY, titulo TEXT, link TEXT UNIQUE, horario INTEGER,
      estado TEXT DEFAULT 'agendada', tentativas INTEGER DEFAULT 0,
      erro TEXT, atualizado INTEGER, real_envio INTEGER)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS agenda ON ofertas(estado, horario)");
  }

  async processar() {
    const now = Date.now();
    const sql = this.sql;
    sql.exec("UPDATE ofertas SET estado='incerta', erro='Envio interrompido' WHERE estado='enviando' AND atualizado < ?", now-300000);
    const publicar = ativo(this.env);
    const item = sql.exec(`UPDATE ofertas SET estado=CASE WHEN real_envio AND ? THEN 'enviando' ELSE 'simulada' END, atualizado=?, tentativas=tentativas+real_envio*?
      WHERE id=(SELECT id FROM ofertas WHERE estado='agendada' AND horario<=?
      AND NOT EXISTS (SELECT 1 FROM ofertas WHERE estado='enviando')
      ORDER BY horario,id LIMIT 1) RETURNING *`, +publicar, now, +publicar, now).toArray()[0];
    if (!item) return;
    const text = item.titulo + "\n\nLink de afiliado • Posso receber comissão\n" + item.link;
    if (item.estado === 'simulada') return;
    let estado = 'incerta', erro = 'Confira o canal antes de reenviar', horario = item.horario;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:CHAT_ID, text}), signal:AbortSignal.timeout(12000)
      });
      const data = await res.json();
      if (res.ok && data.ok === true && data.result?.message_id) {
        estado = 'publicada';
        erro = null;
      } else if (data.ok === false && res.status >= 400 && res.status < 500) {
        estado = 'falhou';
        erro = 'Telegram HTTP ' + res.status;
        if (res.status === 429 && item.tentativas < 3) {
          estado = 'agendada';
          horario = Date.now()+1000*Math.max(900, Number(data.parameters?.retry_after)||0);
        }
      }
    } catch { /* A entrega pode ter ocorrido. Não repetir automaticamente. */ }
    sql.exec("UPDATE ofertas SET estado=?, erro=?, horario=?, atualizado=? WHERE id=?",
      estado, erro, horario, Date.now(), item.id);
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/cron') {
      await this.processar();
      return new Response(null,{status:204});
    }
    if (request.method === 'POST') {
      let body;
      try { body = await request.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error(); }
      catch { return new Response('Dados inválidos.',{status:400}); }
      const publicar = ativo(this.env);
      const alterar = body.acao === 'cancelar' || body.acao === 'reagendar';
      if (body.acao && !alterar) return new Response('Ação inválida.',{status:400});
      if (alterar && (!Number.isSafeInteger(body.id) || body.id < 1))
        return new Response('Oferta inválida.',{status:400});
      if (body.acao === 'cancelar') {
        const result = this.sql.exec("UPDATE ofertas SET estado='cancelada', atualizado=? WHERE id=? AND estado='agendada' RETURNING id", Date.now(), body.id);
        if (!result.toArray().length) return new Response('Somente ofertas agendadas podem ser canceladas.',{status:409});
      } else {
        if ((publicar || body.modo !== undefined) && body.modo !== (publicar ? 'real' : 'teste'))
          return new Response('O modo mudou. Atualize o painel e confirme novamente.',{status:409});
        if (body.acao === 'reagendar') {
          const horario = Date.parse(body.horario);
          if (!Number.isFinite(horario)) return new Response('Confira a data.',{status:400});
          const result = this.sql.exec(`UPDATE ofertas SET estado='agendada', horario=?, atualizado=?, real_envio=?, tentativas=0, erro=NULL
            WHERE id=? AND estado IN ('simulada','cancelada','falhou') RETURNING id`, horario, Date.now(), +publicar, body.id);
          if (!result.toArray().length) return new Response('Oferta não pode ser reagendada. Confira o histórico.',{status:409});
        } else {
          let valores;
          try { valores = oferta(body); }
          catch { return new Response('Confira título, URL HTTPS e data.',{status:400}); }
          const result = this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,atualizado,real_envio)
            VALUES(?,?,?,?,?) ON CONFLICT(link) DO NOTHING RETURNING id`, ...valores, Date.now(), +publicar);
          if (!result.toArray().length) return new Response('Link já cadastrado. Use o histórico para reagendar se disponível.',{status:409});
        }
      }
    }
    const rows = query => this.sql.exec(query).toArray();
    return Response.json({
      ativo:ativo(this.env),
      totais:rows('SELECT estado,count(*) AS total FROM ofertas GROUP BY estado'),
      ofertas:rows('SELECT id,titulo,horario,estado,tentativas,erro,atualizado,real_envio FROM ofertas ORDER BY atualizado DESC,id DESC LIMIT 50')
    },{headers:{'Cache-Control':'no-store'}});
  }
}

const fila = env => env.FILA.get(env.FILA.idFromName('principal'));

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/status') return Response.json({
      robo:'Radar Afiliados', versao:VERSION, servidor:'online',
      modo:ativo(env)?'produção':'teste', divulgacaoAutomatica:ativo(env), painelConfigurado:!!chaveAdmin(env)
    });
    if (path === '/api/teste-telegram') return Response.json(await executarRadar(env));
    if (path === '/api/ofertas') {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado. Confira a chave do painel.',{status:401});
      if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405});
      try { return await fila(env).fetch(request); }
      catch { return new Response('Fila indisponível.',{status:503}); }
    }
    if (!['/','/index.html'].includes(path)) return new Response(null,{status:404});
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fila(env).fetch('https://interno/cron').then(res=>{
      if (!res.ok) throw Error('Falha na fila');
    }));
  }
};
