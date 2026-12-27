import {statusShopee, testarShopee} from "./shopee.js";
import {selecionarOfertas} from "./selecao.js";
import {captarShopee} from "./captacao.js";
import {gerarLinkShopee} from "./links-shopee.js";
import {FluxoShopee} from "./fluxo-shopee.js";
import {Divulgacao} from "./divulgacao.js";
import {MonitorInscritos} from "./monitor.js";
import {formatarOferta} from "./formato-oferta.js";
import {catalogo, paginaCatalogo} from "./catalogo-publico.js";
import {reposicao} from "./reposicao.js";
import {rotaTikTok} from "./tiktok.js";
const VERSION = "1.4.4";
const CHAT_ID = "-1005761750533";
// Diagnóstico único solicitado pelo operador; não altera PUBLICAR.
const TESTE_REAL_ID = "validacao-2026-12-26";
// Lote único aprovado pelo operador para o canal já vinculado.
const LOTE_ID = 'lote-comercial-2026-12-26';
const LOTE_VALIDADE = Date.parse('2026-12-27T02:59:59Z');
const LOTE_INICIO = Date.parse('2026-12-26T12:32:00Z');
const LOTE_COMERCIAL = [
  ['Kit 10 cuecas boxer Polo Wear — confira o preço atual','https://meli.la/2SPFKBL'],
  ['Compressor de ar portátil VERUNTO — confira o preço atual','https://meli.la/1H9ESfo'],
  ['Carregador de bateria automotiva Woosh — confira o preço atual','https://meli.la/1R2mBJa']
];
const LOTE_LINKS = LOTE_COMERCIAL.map(x=>x[1]);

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

function lote(body, agora) {
  if (!Array.isArray(body.itens) || body.itens.length < 1 || body.itens.length > 20) throw Error();
  const inicio = Date.parse(body.horario), validade = Date.parse(body.validade);
  const intervalo = Number(body.intervalo);
  if (!Number.isFinite(inicio) || !Number.isFinite(validade) || inicio < agora-60000 ||
      !Number.isInteger(intervalo) || intervalo < 15 || intervalo > 1440 ||
      validade <= inicio+(body.itens.length-1)*intervalo*60000 || validade > agora+7*86400000) throw Error();
  return body.itens.map((item,i)=>{
    const valores = oferta({titulo:item.titulo,link:item.link,horario:new Date(inicio+i*intervalo*60000).toISOString()});
    const url = new URL(valores[1]);
    if (!(url.hostname === 'meli.la' || url.hostname === 'mercadolivre.com.br' || url.hostname.endsWith('.mercadolivre.com.br')) || url.port) throw Error();
    return [...valores,validade];
  });
}

export class Fila {
  constructor(ctx, env) {
    this.env = env;
    this.sql = ctx.storage.sql;
    this.fluxoShopee = new FluxoShopee(this.sql,env);
    this.divulgacao = new Divulgacao(this.sql,env);
    this.monitor = new MonitorInscritos(this.sql,env,CHAT_ID);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ofertas(
      id INTEGER PRIMARY KEY, titulo TEXT, link TEXT UNIQUE, horario INTEGER,
      estado TEXT DEFAULT 'agendada', tentativas INTEGER DEFAULT 0,
      erro TEXT, atualizado INTEGER, real_envio INTEGER)`);
    if (!this.sql.exec("PRAGMA table_info(ofertas)").toArray().some(c=>c.name==='validade'))
      this.sql.exec("ALTER TABLE ofertas ADD COLUMN validade INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS agenda ON ofertas(estado, horario)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS diagnosticos(id TEXT PRIMARY KEY, estado TEXT, atualizado INTEGER)");
  }

  statusLoteComercial() {
    const linhas = this.sql.exec("SELECT estado, count(*) AS total FROM ofertas WHERE link IN (?,?,?) GROUP BY estado",...LOTE_LINKS).toArray();
    const marcado = this.sql.exec("SELECT estado FROM diagnosticos WHERE id=?", LOTE_ID).toArray()[0];
    const proxima = this.sql.exec("SELECT min(horario) AS horario FROM ofertas WHERE link IN (?,?,?) AND estado='agendada'",...LOTE_LINKS).toArray()[0]?.horario;
    return Response.json({versao:VERSION, modo:ativo(this.env)?'produção':'teste', lote:marcado?.estado || 'pendente',
      total:linhas.reduce((n,x)=>n+x.total,0), estados:linhas, proximaProgramada:proxima ? new Date(proxima).toISOString() : null},{headers:{'Cache-Control':'no-store'}});
  }

  cadastrarLoteComercial(now=Date.now()) {
    if (!ativo(this.env) || now<LOTE_INICIO || now+60*60000>=LOTE_VALIDADE) return false;
    if (this.sql.exec("SELECT id FROM diagnosticos WHERE id=?",LOTE_ID).toArray().length) return false;
    // Uma única instrução SQL atômica para cadastrar os três links autorizados.
    const valores = LOTE_COMERCIAL.flatMap(([titulo,link],i)=>[titulo,link,now+i*30*60000,now,LOTE_VALIDADE]);
    this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,atualizado,real_envio,validade)
      VALUES(?,?,?,?,1,?),(?,?,?,?,1,?),(?,?,?,?,1,?)
      ON CONFLICT(link) DO NOTHING`,...valores);
    // Se houver interrupção entre as duas instruções, a unicidade dos links
    // evita novo cadastro. Ofertas canceladas, publicadas ou incertas não são reabertas.
    this.sql.exec("INSERT INTO diagnosticos(id,estado,atualizado) VALUES(?,'cadastrado',?) ON CONFLICT(id) DO NOTHING",LOTE_ID,now);
    return true;
  }

  statusTesteReal() {
    const row = this.sql.exec("SELECT estado,atualizado FROM diagnosticos WHERE id=?", TESTE_REAL_ID).toArray()[0];
    const estado = row?.estado === 'iniciado' && Date.now()-row.atualizado > 60000 ? 'incerta' : (row?.estado || 'pendente');
    return Response.json({versao:VERSION, testeReal:estado, horario:row ? new Date(row.atualizado).toISOString() : null},{headers:{'Cache-Control':'no-store'}});
  }

  async testeRealUmaVez() {
    // Não altera a fila nem liga a publicidade automática. A reserva persistente
    // precede a chamada externa; falhas incertas nunca são reenviadas.
    if (!this.env.TELEGRAM_BOT_TOKEN || !chaveAdmin(this.env)) return false;
    const item = this.sql.exec("INSERT INTO diagnosticos(id,estado,atualizado) VALUES(?,'iniciado',?) ON CONFLICT(id) DO NOTHING RETURNING id", TESTE_REAL_ID, Date.now()).toArray()[0];
    if (!item) return false;
    let estado = 'incerta';
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:CHAT_ID,text:'✅ Radar Afiliados — teste real de envio. Esta é uma mensagem de diagnóstico, não uma oferta. Nenhuma compra necessária.'}),
        signal:AbortSignal.timeout(12000)
      });
      const data = await res.json();
      if (res.ok && data.ok === true && data.result?.message_id) estado = 'enviado';
      else if (data.ok === false && res.status >= 400 && res.status < 500) estado = 'falhou';
    } catch { /* Não repetir um envio de resultado incerto. */ }
    this.sql.exec("UPDATE diagnosticos SET estado=?,atualizado=? WHERE id=?", estado, Date.now(), TESTE_REAL_ID);
    return true;

  }

  async processar() {
    const now = Date.now();
    const sql = this.sql;
    sql.exec("UPDATE ofertas SET estado='incerta', erro='Envio interrompido' WHERE estado='enviando' AND atualizado < ?", now-300000);
    sql.exec("UPDATE ofertas SET estado='expirada', erro='Validade encerrada', atualizado=? WHERE estado='agendada' AND validade IS NOT NULL AND validade<=?", now, now);
    const publicar = ativo(this.env);
    const item = sql.exec(`UPDATE ofertas SET estado=CASE WHEN real_envio AND ? THEN 'enviando' ELSE 'simulada' END, atualizado=?, tentativas=tentativas+real_envio*?
      WHERE id=(SELECT id FROM ofertas WHERE estado='agendada' AND horario<=?
      AND NOT EXISTS (SELECT 1 FROM ofertas WHERE estado='enviando')
      AND (link NOT IN (?,?,?) OR NOT EXISTS (SELECT 1 FROM ofertas AS anterior
        WHERE anterior.link IN (?,?,?) AND anterior.estado IN ('publicada','incerta')
        AND anterior.atualizado>?))
      ORDER BY horario,id LIMIT 1) RETURNING *`, +publicar, now, +publicar, now, ...LOTE_LINKS, ...LOTE_LINKS, now-30*60000).toArray()[0];
    if (!item) return;
    const text = formatarOferta(item);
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
    const caminho = new URL(request.url).pathname;
    if (caminho === '/catalogo-publico') {
      if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
      return paginaCatalogo(catalogo(this.sql),request.method);
    }
    if (caminho === '/divulgacao-painel' && request.method==='GET')
      return Response.json({...this.divulgacao.painel(),inscritos:this.monitor.status()},{headers:{'Cache-Control':'no-store'}});
    if (caminho.startsWith('/r/'))return this.divulgacao.redirecionar(caminho.slice(3),request.method);
    if (caminho === '/shopee-fluxo') {
      if(request.method==='GET')return Response.json(this.fluxoShopee.status(),{headers:{'Cache-Control':'no-store'}});
      if(request.method==='POST')return Response.json(await this.fluxoShopee.executar(),{headers:{'Cache-Control':'no-store'}});
      return new Response(null,{status:405});
    }
    if (caminho === '/teste-real-status') return this.statusTesteReal();
    if (caminho === '/lote-comercial-status') return this.statusLoteComercial();
    if (caminho === '/cron') {
      this.cadastrarLoteComercial();
      await this.processar();
      try{await this.divulgacao.executar();}catch{console.log('Falha isolada no módulo de divulgação');}
      try{await this.monitor.atualizar();}catch{console.log('Falha isolada no monitor de inscritos');}
      return new Response(null,{status:204});
    }
    let resultadoLote;
    if (request.method === 'POST') {
      let body;
      try { body = await request.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error(); }
      catch { return new Response('Dados inválidos.',{status:400}); }
      const publicar = ativo(this.env);
      const alterar = body.acao === 'cancelar' || body.acao === 'reagendar';
      if (body.acao && !alterar && body.acao !== 'lote') return new Response('Ação inválida.',{status:400});
      if (alterar && (!Number.isSafeInteger(body.id) || body.id < 1))
        return new Response('Oferta inválida.',{status:400});
      if (body.acao === 'cancelar') {
        const result = this.sql.exec("UPDATE ofertas SET estado='cancelada', atualizado=? WHERE id=? AND estado='agendada' RETURNING id", Date.now(), body.id);
        if (!result.toArray().length) return new Response('Somente ofertas agendadas podem ser canceladas.',{status:409});
      } else {
        if ((publicar || body.modo !== undefined) && body.modo !== (publicar ? 'real' : 'teste'))
          return new Response('O modo mudou. Atualize o painel e confirme novamente.',{status:409});
        if (body.acao === 'lote') {
          let itens;
          const agora = Date.now();
          try { itens = lote(body, agora); }
          catch { return new Response('Confira os links oficiais do Mercado Livre, títulos, datas e intervalo (mínimo 15 minutos).',{status:400}); }
          resultadoLote = {agendadas:0,duplicadas:0};
          for (const [titulo,link,horario,validade] of itens) {
            const inserido = this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,atualizado,real_envio,validade)
              VALUES(?,?,?,?,?,?) ON CONFLICT(link) DO NOTHING RETURNING id`,titulo,link,horario,agora,+publicar,validade).toArray().length;
            resultadoLote[inserido?'agendadas':'duplicadas']++;
          }
        } else if (body.acao === 'reagendar') {
          const horario = Date.parse(body.horario);
          if (!Number.isFinite(horario)) return new Response('Confira a data.',{status:400});
          const result = this.sql.exec(`UPDATE ofertas SET estado='agendada', horario=?, atualizado=?, real_envio=?, tentativas=0, erro=NULL
            WHERE id=? AND estado IN ('simulada','cancelada','falhou') AND (validade IS NULL OR validade>?) RETURNING id`, horario, Date.now(), +publicar, body.id, Math.max(horario,Date.now()));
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
      resultadoLote,
      reposicao:reposicao(this.sql,Date.now(),ativo(this.env)),
      totais:rows('SELECT estado,count(*) AS total FROM ofertas GROUP BY estado'),
      ofertas:rows('SELECT id,titulo,horario,estado,tentativas,erro,atualizado,real_envio,validade FROM ofertas ORDER BY atualizado DESC,id DESC LIMIT 50')
    },{headers:{'Cache-Control':'no-store'}});
  }
}

const fila = env => env.FILA.get(env.FILA.idFromName('principal'));

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/tiktok/')) return rotaTikTok(request,env,chaveAdmin(env));
    if (path === '/ofertas' || path === '/ofertas/') {
      if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      try {return await fila(env).fetch(new Request('https://interno/catalogo-publico',{method:request.method}));}
      catch {return paginaCatalogo([],request.method,503);}
    }
    if (path.startsWith('/r/')) {
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
      if(!/^\/r\/[a-z-]{1,40}$/.test(path))return new Response(null,{status:404});
      try{return await fila(env).fetch(new Request('https://interno'+path,{method:request.method}));}
      catch{return new Response('Canal temporariamente indisponível.',{status:503});}
    }
    if (path === '/api/divulgacao') {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado.',{status:401});
      if(request.method!=='GET')return new Response(null,{status:405});
      try{return await fila(env).fetch(new Request('https://interno/divulgacao-painel'));}
      catch{return new Response('Painel indisponível.',{status:503});}
    }
    if (path === '/api/status') return Response.json({
      robo:'Radar Afiliados', versao:VERSION, servidor:'online',
      modo:ativo(env)?'produção':'teste', divulgacaoAutomatica:ativo(env), painelConfigurado:!!chaveAdmin(env), shopee:statusShopee(env).estado
    });
    if (path === '/api/selecao/preview') {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado.',{status:401});
      if (request.method !== 'POST') return new Response(null,{status:405});
      try {
        const leitor=request.body?.getReader();
        if(!leitor) throw Error();
        const decoder=new TextDecoder(); let corpo='', bytes=0;
        while(true){const {done,value}=await leitor.read(); if(done) break;
          bytes+=value.byteLength;
          if(bytes>128000){await leitor.cancel();return new Response('Entrada grande demais.',{status:413});}
          corpo+=decoder.decode(value,{stream:true});
        }
        corpo+=decoder.decode();
        const body=JSON.parse(corpo);
        return Response.json(selecionarOfertas(body.itens,{limit:body.limit??10,jaPublicados:body.jaPublicados??[]}),{headers:{'Cache-Control':'no-store'}});
      } catch {return new Response('Entrada inválida.',{status:400});}
    }
    if (path === '/api/shopee/fluxo') {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado.',{status:401});
      if (!['GET','POST'].includes(request.method))return new Response(null,{status:405});
      try{return await fila(env).fetch(new Request('https://interno/shopee-fluxo',{method:request.method}));}
      catch{return new Response('Fila indisponível.',{status:503});}
    }
    if (path === '/api/shopee/status' || path === '/api/shopee/teste' || path === '/api/shopee/captacao' || path === '/api/shopee/link') {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado.',{status:401});
      if (path === '/api/shopee/status' && request.method === 'GET')
        return Response.json(statusShopee(env),{headers:{'Cache-Control':'no-store'}});
      if (path === '/api/shopee/teste' && request.method === 'POST')
        return Response.json(await testarShopee(env),{headers:{'Cache-Control':'no-store'}});
      if (path === '/api/shopee/captacao' && request.method === 'POST')
        return Response.json(await captarShopee(env),{headers:{'Cache-Control':'no-store'}});
      if (path === '/api/shopee/link' && request.method === 'POST') {
        try {
          const leitor=request.body?.getReader();
          if(!leitor) throw Error();
          const decoder=new TextDecoder(); let corpo='',bytes=0;
          while(true){const {done,value}=await leitor.read();if(done)break;
            bytes+=value.byteLength;
            if(bytes>4000){await leitor.cancel();return new Response('Entrada grande demais.',{status:413});}
            corpo+=decoder.decode(value,{stream:true});
          }
          corpo+=decoder.decode();
          const entrada=JSON.parse(corpo);
          if(typeof entrada?.produto!=='string') throw Error();
          return Response.json(await gerarLinkShopee(env,entrada.produto),{headers:{'Cache-Control':'no-store'}});
        }catch{return new Response('Entrada inválida.',{status:400});}
      }
      return new Response(null,{status:405});
    }
    if (path === '/api/lote-comercial-status') {
      if (request.method !== 'GET') return new Response(null,{status:405});
      try { return await fila(env).fetch(new Request('https://interno/lote-comercial-status')); }
      catch { return new Response('Fila indisponível.',{status:503}); }
    }
    if (path === '/api/teste-real-status') {
      if (request.method !== 'GET') return new Response(null,{status:405});
      try { return await fila(env).fetch(new Request('https://interno/teste-real-status')); }
      catch { return new Response('Fila indisponível.',{status:503}); }
    }
    if (path === '/api/teste-telegram') return Response.json(await executarRadar(env));
    if (path === '/api/ofertas') {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado. Confira a chave do painel.',{status:401});
      if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405});
      try { return await fila(env).fetch(request); }
      catch { return new Response('Fila indisponível.',{status:503}); }
    }
    if (!['/','/index.html','/divulgacao.html'].includes(path)) return new Response(null,{status:404});
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fila(env).fetch('https://interno/cron').then(res=>{
      if (!res.ok) throw Error('Falha na fila');
    }));
  }
};
