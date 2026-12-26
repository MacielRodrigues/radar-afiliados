const VERSION = "1.2.0";
const CHAT_ID = "-1005761750533";

async function testarTelegram(env) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error("Token do Telegram ausente");
  }

  const resposta = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getChatMember`,
    {
      method: "POST",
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
    dados.result.status === "administrator" &&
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

const ativo = env => env.PUBLICAR === "true" && !!env.TELEGRAM_BOT_TOKEN && !!env.RADAR_ADMIN;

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
      let valores;
      try { valores = oferta(await request.json()); }
      catch { return new Response('Confira título, URL HTTPS e data.',{status:400}); }
      const result = this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,atualizado,real_envio)
        VALUES(?,?,?,?,?) ON CONFLICT(link) DO NOTHING RETURNING id`, ...valores, Date.now(), +ativo(this.env));
      if (!result.toArray().length) return new Response('Link já cadastrado.',{status:409});
    }
    const rows = query => this.sql.exec(query).toArray();
    return Response.json({
      ativo:ativo(this.env),
      totais:rows('SELECT estado,count(*) AS total FROM ofertas GROUP BY estado'),
      ofertas:rows('SELECT titulo,horario,estado,tentativas,erro,atualizado FROM ofertas ORDER BY atualizado DESC,id DESC LIMIT 50')
    },{headers:{'Cache-Control':'no-store'}});
  }
}

const fila = env => env.FILA.get(env.FILA.idFromName(env.TEST_HASH ? 'teste-bde8' : 'principal'));

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/status') return Response.json({
      robo:'Radar Afiliados', versao:VERSION, servidor:'online',
      modo:ativo(env)?'produção':'teste', divulgacaoAutomatica:ativo(env), painelConfigurado:!!env.RADAR_ADMIN
    });
    if (path === '/api/teste-telegram') return Response.json(await executarRadar(env));
    if (path === '/api/ofertas') {
      const auth = request.headers.get('Authorization') || '';
      const preview = Date.now() < 1798247910000 && env.PUBLICAR === 'false' && !env.RADAR_ADMIN && !env.TELEGRAM_BOT_TOKEN &&
        env.TEST_HASH && /^Bearer [a-f0-9]{64}$/.test(auth) &&
        Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(auth.slice(7)))), b=>b.toString(16).padStart(2,'0')).join('') === env.TEST_HASH;
      if (!preview && (!env.RADAR_ADMIN || auth !== 'Bearer '+env.RADAR_ADMIN))
        return new Response('Acesso negado. Verifique RADAR_ADMIN.',{status:401});
      if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405});
      if (preview && request.method === 'POST' && new URL(request.url).search === '?simular')
        return fila(env).fetch('https://interno/cron');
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
