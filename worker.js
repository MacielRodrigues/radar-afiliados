import {statusShopee, testarShopee} from "./shopee.js";
import {selecionarOfertas} from "./selecao.js";
import {captarShopee} from "./captacao.js";
import {gerarLinkShopee} from "./links-shopee.js";
import {FluxoShopee} from "./fluxo-shopee.js";
import {Divulgacao} from "./divulgacao.js";
import {MonitorInscritos} from "./monitor.js";
import {formatarOferta} from "./formato-oferta.js";
import {catalogo, paginaCatalogo, filtrosCatalogo, ofertaSelecionada, CATALOGO_CANONICO} from "./catalogo-publico.js";
import {reposicao} from "./reposicao.js";
import {rotaTikTok} from "./tiktok.js";
import {protegerAdmin, lerJsonLimitado, respostaEntrada, linkOfertaPermitido, reforcarResposta} from "./seguranca.js";
import {conferirSessao, emitirSessao} from "./mfa.js";
import {paginaPrivacidade, paginaConfiguracaoMfa} from "./privacidade.js";
import {prepararReposicao, existeLinkEquivalente, produtoIdML, existeProduto, rascunhoComProduto} from "./preparacao.js";
import {Operacao, registrarCiclo} from "./operacao.js";
import {paginaDivulgacao} from "./pagina-divulgacao.js";
import {Rascunhos,envioFoto} from "./rascunhos.js";
import {TesteOpenRouter, origemPermitida} from "./radar-ia/openrouter.mjs";
import {TesteCloudflareAI, origemCloudflare} from "./radar-ia/cloudflare-ai.mjs";
import {CampanhaAI, origemCampanha} from "./radar-ia/campanha-ai.mjs";
import {CliquesProduto,scriptCliques} from "./cliques-produto.js";
import {Financeiro} from "./financeiro.js";
const VERSION = "1.5.15-preview";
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
      signal: AbortSignal.timeout(12000), redirect: "error",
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
  if(typeof body.titulo!=="string" || typeof body.horario!=="string") throw Error();
  const titulo = body.titulo.trim();
  const url = linkOfertaPermitido(body.link);
  const horario = Date.parse(body.horario);
  if (!titulo || titulo.length > 240 || /[\r\n]/.test(titulo) ||
      !url || !Number.isFinite(horario)) throw Error();
  return [titulo, url, horario, produtoIdML(body.produtoId,url)];
}

function lote(body, agora) {
  if (!Array.isArray(body.itens) || body.itens.length < 1 || body.itens.length > 20) throw Error();
  const inicio = Date.parse(body.horario), validade = Date.parse(body.validade);
  const intervalo = Number(body.intervalo);
  if (!Number.isFinite(inicio) || !Number.isFinite(validade) || inicio < agora-60000 ||
      !Number.isInteger(intervalo) || intervalo < 15 || intervalo > 1440 ||
      validade <= inicio+(body.itens.length-1)*intervalo*60000 || validade > agora+7*86400000) throw Error();
  return body.itens.map((item,i)=>{
    const valores = oferta({titulo:item.titulo,link:item.link,produtoId:item.produtoId,horario:new Date(inicio+i*intervalo*60000).toISOString()});
    if (!linkOfertaPermitido(valores[1],true)) throw Error();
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
    this.operacao = new Operacao(this.sql);
    this.testeOpenRouter = new TesteOpenRouter(this.sql,env);
    this.testeCloudflare = new TesteCloudflareAI(this.sql,env);
    this.campanhaAI = new CampanhaAI(this.sql,env);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ofertas(
      id INTEGER PRIMARY KEY, titulo TEXT, link TEXT UNIQUE, horario INTEGER,
      estado TEXT DEFAULT 'agendada', tentativas INTEGER DEFAULT 0,
      erro TEXT, atualizado INTEGER, real_envio INTEGER)`);
    if (!this.sql.exec("PRAGMA table_info(ofertas)").toArray().some(c=>c.name==='validade'))
      this.sql.exec("ALTER TABLE ofertas ADD COLUMN validade INTEGER");
    if (!this.sql.exec("PRAGMA table_info(ofertas)").toArray().some(c=>c.name==='publicacao_json'))
      this.sql.exec("ALTER TABLE ofertas ADD COLUMN publicacao_json TEXT");
    if (!this.sql.exec("PRAGMA table_info(ofertas)").toArray().some(c=>c.name==='produto_id'))
      this.sql.exec("ALTER TABLE ofertas ADD COLUMN produto_id TEXT");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS ofertas_produto_id ON ofertas(produto_id) WHERE produto_id IS NOT NULL");
    this.rascunhos = new Rascunhos(ctx.storage);
    this.cliquesProduto = new CliquesProduto(this.sql);
    this.financeiro = new Financeiro(ctx.storage);
    this.sql.exec("CREATE INDEX IF NOT EXISTS agenda ON ofertas(estado, horario)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS diagnosticos(id TEXT PRIMARY KEY, estado TEXT, atualizado INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS limites_operacao(operacao TEXT PRIMARY KEY, atualizado INTEGER NOT NULL)");
  }

  reservarOperacao(operacao, agora=Date.now()) {
    if (!["telegram-teste","shopee-teste","shopee-captacao","shopee-link"].includes(operacao))return false;
    return this.sql.exec(`INSERT INTO limites_operacao(operacao,atualizado) VALUES(?,?)
      ON CONFLICT(operacao) DO UPDATE SET atualizado=excluded.atualizado
      WHERE limites_operacao.atualizado<=? RETURNING operacao`,operacao,agora,agora-60000).toArray().length===1;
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
        method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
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
    if (item.estado === 'simulada') return;
    if (!linkOfertaPermitido(item.link)||typeof item.titulo!=="string"||!item.titulo.trim()||item.titulo.length>240||/[\r\n]/.test(item.titulo)) {
      sql.exec("UPDATE ofertas SET estado='bloqueada_seguranca',erro='Oferta requer revisão de segurança',atualizado=? WHERE id=?",Date.now(),item.id);
      return;
    }
    let envio={metodo:'sendMessage',dados:{text:formatarOferta(item)}};
    if(item.publicacao_json){
      try{envio=envioFoto(item);}
      catch{sql.exec("UPDATE ofertas SET estado='bloqueada_seguranca',erro='Foto ou mensagem requer revisão',atualizado=? WHERE id=?",Date.now(),item.id);return;}
    }
    let estado = 'incerta', erro = 'Confira o canal antes de reenviar', horario = item.horario;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.env.TELEGRAM_BOT_TOKEN}/${envio.metodo}`, {
        method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:CHAT_ID, ...envio.dados}), signal:AbortSignal.timeout(12000)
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
    if (caminho === '/ia/campanha/teste') {
      if(request.method==='GET')return this.campanhaAI.status();
      if(request.method==='POST'){const body=await request.json();return this.campanhaAI.executar(body.modo);}
      return new Response(null,{status:405});
    }
    if (caminho === '/ia/cloudflare/teste') {
      if(request.method==='GET')return this.testeCloudflare.status();
      if(request.method==='POST')return this.testeCloudflare.executar();
      return new Response(null,{status:405});
    }
    if (caminho === '/ia/openrouter/teste') {
      if(request.method==='GET')return this.testeOpenRouter.status();
      if(request.method==='POST')return this.testeOpenRouter.executar();
      return new Response(null,{status:405});
    }
    if (caminho === '/financeiro-interno') return this.financeiro.responder(request);
    if (caminho === '/api/rascunhos') return this.rascunhos.responder(request,ativo(this.env));
    if (caminho === '/reposicao/preparar') {
      if(request.method!=='POST')return new Response(null,{status:405});
      try{
        const entrada=await lerJsonLimitado(request,65536);
        return Response.json(prepararReposicao(this.sql,entrada,Date.now(),ativo(this.env)),{headers:{'Cache-Control':'no-store'}});
      }catch(e){return respostaEntrada(e);}
    }
    if (caminho === '/mfa/reservar' && request.method==='POST') {
      const counter=Number(request.headers.get('X-Radar-Counter'));
      const now=Math.floor(Date.now()/30000);
      if(!Number.isSafeInteger(counter)||counter<now-2||counter>now+2)return new Response(null,{status:400});
      const resultado=this.sql.exec("INSERT INTO limites_operacao(operacao,atualizado) VALUES('mfa-counter',?) ON CONFLICT(operacao) DO UPDATE SET atualizado=excluded.atualizado WHERE atualizado<excluded.atualizado RETURNING atualizado",counter).toArray();
      return new Response(null,{status:resultado.length?204:409});
    }
    if (caminho === '/catalogo-publico') {
      if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
      const u=new URL(request.url);
      return paginaCatalogo(catalogo(this.sql),request.method,200,{filtros:filtrosCatalogo(u.searchParams),indexavel:u.searchParams.get("indexavel")==="1",oferta:ofertaSelecionada(u.searchParams)});
    }
    if (caminho === '/catalogo-clique' && request.method==='POST'){
      const body=await request.json();
      return new Response(null,{status:this.cliquesProduto.registrar(body.id)?204:404});
    }
    if (caminho === '/divulgacao-painel' && request.method==='GET')
      return Response.json({...this.divulgacao.painel(),materiais:catalogo(this.sql).map(({id,titulo,loja,categoria,validade})=>({id,titulo,loja,categoria,validade})),cliquesProduto:this.cliquesProduto.painel(),inscritos:this.monitor.status()},{headers:{'Cache-Control':'no-store'}});
    if (caminho.startsWith('/r/'))return this.divulgacao.redirecionar(caminho.slice(3),request.method,Date.now(),ofertaSelecionada(new URL(request.url).searchParams));
    if (caminho === '/shopee-fluxo') {
      if(request.method==='GET')return Response.json(this.fluxoShopee.status(),{headers:{'Cache-Control':'no-store'}});
      if(request.method==='POST')return Response.json(await this.fluxoShopee.executar(),{headers:{'Cache-Control':'no-store'}});
      return new Response(null,{status:405});
    }
    if (caminho.startsWith('/limite-externo/')) {
      if (request.method!=='POST') return new Response(null,{status:405});
      return this.reservarOperacao(caminho.slice('/limite-externo/'.length)) ? new Response(null,{status:204}) : new Response('Aguarde antes de repetir.',{status:429,headers:{'Retry-After':'60'}});
    }
    if (caminho === '/teste-real-status') return request.method==='GET'?this.statusTesteReal():new Response(null,{status:405});
    if (caminho === '/lote-comercial-status') return request.method==='GET'?this.statusLoteComercial():new Response(null,{status:405});
    if (caminho === '/cron') {
      await registrarCiclo(this.operacao,async()=>{
        this.cadastrarLoteComercial();
        await this.processar();
        let estado='ok';
        try{this.cliquesProduto.limpar();}catch{console.log('Falha isolada na limpeza de cliques de produto');}
        try{await this.divulgacao.executar();}catch{estado='parcial';console.log('Falha isolada no módulo de divulgação');}
        try{await this.monitor.atualizar();}catch{estado='parcial';console.log('Falha isolada no monitor de inscritos');}
        return estado;
      });
      return new Response(null,{status:204});
    }
    if (caminho !== '/api/ofertas') return new Response(null,{status:404});
    if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405});
    let resultadoLote;
    if (request.method === 'POST') {
      let body;
      try { body = await lerJsonLimitado(request,65536); }
      catch(e) { return respostaEntrada(e); }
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
          for (const [titulo,link,horario,produtoId,validade] of itens) {
            if(existeLinkEquivalente(this.sql,link)||existeProduto(this.sql,produtoId)||rascunhoComProduto(this.sql,produtoId)){resultadoLote.duplicadas++;continue;}
            const inserido = this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,atualizado,real_envio,validade,produto_id)
              VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id`,titulo,link,horario,agora,+publicar,validade,produtoId).toArray().length;
            resultadoLote[inserido?'agendadas':'duplicadas']++;
          }
        } else if (body.acao === 'reagendar') {
          const horario = Date.parse(body.horario);
          if (!Number.isFinite(horario)) return new Response('Confira a data.',{status:400});
          const anterior=this.sql.exec("SELECT titulo,link FROM ofertas WHERE id=?",body.id).toArray()[0];
          if(anterior && (!linkOfertaPermitido(anterior.link)||typeof anterior.titulo!=="string"||!anterior.titulo.trim()||anterior.titulo.length>240||/[\r\n]/.test(anterior.titulo)))return new Response('Oferta requer revisão de segurança.',{status:409});
          const result = this.sql.exec(`UPDATE ofertas SET estado='agendada', horario=?, atualizado=?, real_envio=?, tentativas=0, erro=NULL
            WHERE id=? AND estado IN ('simulada','cancelada','falhou') AND (validade IS NULL OR validade>?) RETURNING id`, horario, Date.now(), +publicar, body.id, Math.max(horario,Date.now()));
          if (!result.toArray().length) return new Response('Oferta não pode ser reagendada. Confira o histórico.',{status:409});
        } else {
          let valores;
          try { valores = oferta(body); }
          catch { return new Response('Confira título, link oficial de produto/afiliado e data.',{status:400}); }
          if(existeLinkEquivalente(this.sql,valores[1])||existeProduto(this.sql,valores[3])||rascunhoComProduto(this.sql,valores[3]))return new Response('Link ou produto já cadastrado. Use o histórico para reagendar se disponível.',{status:409});
          const result = this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,produto_id,atualizado,real_envio)
            VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id`, ...valores, Date.now(), +publicar);
          if (!result.toArray().length) return new Response('Link ou produto já cadastrado. Use o histórico para reagendar se disponível.',{status:409});
        }
      }
    }
    const rows = query => this.sql.exec(query).toArray();
    return Response.json({
      ativo:ativo(this.env),
      resultadoLote,
      reposicao:reposicao(this.sql,Date.now(),ativo(this.env)),
      operacao:this.operacao.status(),
      totais:rows('SELECT estado,count(*) AS total FROM ofertas GROUP BY estado'),
      ofertas:rows('SELECT id,titulo,horario,estado,tentativas,erro,atualizado,real_envio,validade,produto_id FROM ofertas ORDER BY atualizado DESC,id DESC LIMIT 50')
    },{headers:{'Cache-Control':'no-store'}});
  }
}

const fila = env => env.FILA.get(env.FILA.idFromName('principal'));

async function limitarOperacao(env,operacao){
  try{
    const res=await fila(env).fetch(new Request('https://interno/limite-externo/'+operacao,{method:'POST'}));
    if(res.status===204)return null;
    if(res.status===429)return res;
  }catch{}
  return new Response('Proteção temporariamente indisponível.',{status:503});
}

async function rotear(request,env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if(path==='/robots.txt'||path==='/sitemap.xml'){
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      const oficial=url.origin===new URL(CATALOGO_CANONICO).origin;
      if(path==='/sitemap.xml'&&!oficial)return new Response(null,{status:404,headers:{'X-Robots-Tag':'noindex'}});
      const body=path==='/robots.txt'?(oficial?'User-agent: *\nDisallow: /api/\nDisallow: /r/\nSitemap: '+url.origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n'):'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+CATALOGO_CANONICO+'</loc></url></urlset>\n';
      return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':path==='/robots.txt'?'text/plain; charset=utf-8':'application/xml; charset=utf-8','Cache-Control':'public, max-age=300','X-Robots-Tag':'noindex'}});
    }
    if(['/privacidade','/privacidade.html','/configurar-mfa'].includes(path)){
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      return path==='/configurar-mfa'?paginaConfiguracaoMfa(request.method):paginaPrivacidade(request.method);
    }
    if(['/divulgacao','/divulgacao.html','/divulgacao/'].includes(path)){
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      return paginaDivulgacao(request.method);
    }
    const protegidas = new Set(['/api/rascunhos','/api/ofertas','/api/divulgacao','/api/financeiro','/api/selecao/preview','/api/shopee/fluxo','/api/shopee/status','/api/shopee/teste','/api/shopee/captacao','/api/shopee/link','/api/lote-comercial-status','/api/teste-real-status','/api/teste-telegram','/api/tiktok/status','/api/admin/sessao','/api/reposicao/preparar','/api/ia/openrouter/teste','/api/ia/cloudflare/teste','/api/ia/campanha/teste']);
    const statusPrivado = path==='/api/status' && request.headers.has('Authorization');
    if (protegidas.has(path)||statusPrivado) {
      const negado=await protegerAdmin(request,env,chaveAdmin(env));
      if(negado)return negado;
      if(path==='/api/admin/sessao'){
        if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
        return emitirSessao(request,env,chaveAdmin(env),async counter=>{
          try{
            const r=await fila(env).fetch(new Request('https://interno/mfa/reservar',{method:'POST',headers:{'X-Radar-Counter':String(counter)}}));
            return r.status===204?true:r.status===409?false:null;
          }catch{return null;}
        });
      }
      const mfa=await conferirSessao(request,env,chaveAdmin(env));
      if(mfa)return mfa;
    }
    if(path==='/api/ia/campanha/teste'){
      if(!['GET','POST'].includes(request.method))return new Response(null,{status:405});
      if(!origemCampanha(env,url.origin))return new Response('Teste desativado neste ambiente.',{status:403});
      let body;
      if(request.method==='POST'){
        try{
          body=await lerJsonLimitado(request,128);
          if(body.confirmar!==true||!['simulado','simulado_groq','simulado_gemini','real','real_groq'].includes(body.modo)||Object.keys(body).length!==2)return new Response('Confirmação e modo explícitos necessários.',{status:400});
        }catch(e){return respostaEntrada(e);}
      }
      try{return await fila(env).fetch(new Request('https://interno/ia/campanha/teste',{method:request.method,body:body?JSON.stringify({modo:body.modo}):undefined}));}
      catch{return new Response('Teste indisponível.',{status:503});}
    }
    if(path==='/api/ia/openrouter/teste'||path==='/api/ia/cloudflare/teste'){
      if(!['GET','POST'].includes(request.method))return new Response(null,{status:405});
      if(!(path==='/api/ia/cloudflare/teste'?origemCloudflare(env,url.origin):origemPermitida(env,url.origin)))return new Response('Diagnóstico desativado neste ambiente.',{status:403});
      if(request.method==='POST'){
        try{
          const body=await lerJsonLimitado(request,128);
          if(body.confirmar!==true||Object.keys(body).length!==1)return new Response('Confirmação explícita necessária.',{status:400});
        }catch(e){return respostaEntrada(e);}
      }
      try{return await fila(env).fetch(new Request('https://interno'+path.slice(4),{method:request.method}));}
      catch{return new Response('Diagnóstico indisponível.',{status:503});}
    }
    if (path.startsWith('/api/tiktok/')) return rotaTikTok(request,env,chaveAdmin(env));
    if(path==='/catalogo-cliques.js'){
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
      const r=scriptCliques();return request.method==='HEAD'?new Response(null,{headers:r.headers}):r;
    }
    if(path==='/api/catalogo/clique'){
      if(request.method!=='POST')return new Response(null,{status:405});
      // Sem cookies e sem IP: limite agregado, separado da autenticação administrativa.
      if(request.headers.get('Origin')!==url.origin||
         (request.headers.has('Sec-Fetch-Site')&&request.headers.get('Sec-Fetch-Site')!=='same-origin'))return new Response(null,{status:403});
      if(request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return new Response(null,{status:415});
      let body;
      try{
        body=await lerJsonLimitado(request,80);
        if(Object.keys(body).length!==1||!Number.isSafeInteger(body.id)||body.id<1)return new Response(null,{status:400});
      }catch(e){return respostaEntrada(e);}
      try{
        if(!env.RADAR_RATE_LIMIT||!(await env.RADAR_RATE_LIMIT.limit({key:'catalogo-clique-publico'})).success)return new Response(null,{status:429});
        return await fila(env).fetch(new Request('https://interno/catalogo-clique',{method:'POST',body:JSON.stringify(body)}));
      }catch{return new Response(null,{status:503});}
    }
    if (path === '/ofertas' || path === '/ofertas/') {
      if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      const u=new URL(request.url), filtros=filtrosCatalogo(u.searchParams);
      const interno=new URL('https://interno/catalogo-publico');
      if(filtros.q)interno.searchParams.set('q',filtros.q);
      if(filtros.categoria)interno.searchParams.set('categoria',filtros.categoria);
      const oferta=ofertaSelecionada(u.searchParams);if(oferta)interno.searchParams.set('oferta',String(oferta));
      if(u.origin===new URL(CATALOGO_CANONICO).origin)interno.searchParams.set('indexavel','1');
      try {return await fila(env).fetch(new Request(interno,{method:request.method}));}
      catch {return paginaCatalogo([],request.method,503,{filtros});}
    }
    if (path.startsWith('/r/')) {
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
      if(!/^\/r\/[a-z-]{1,40}$/.test(path))return new Response(null,{status:404});
      const interno=new URL('https://interno'+path);
      if(path==='/r/indicacao-produto'){
        const oferta=ofertaSelecionada(url.searchParams);if(!oferta)return new Response(null,{status:404});
        interno.searchParams.set('oferta',String(oferta));
      }
      try{return await fila(env).fetch(new Request(interno,{method:request.method}));}
      catch{return new Response('Canal temporariamente indisponível.',{status:503});}
    }
    if(path==='/api/reposicao/preparar'){
      if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
      try{return await fila(env).fetch(new Request('https://interno/reposicao/preparar',{method:'POST',body:request.body,duplex:'half'}));}
      catch{return new Response('Fila indisponível.',{status:503});}
    }
    if(path==='/api/financeiro'){
      if(!['GET','POST'].includes(request.method))return new Response(null,{status:405});
      const interno=new URL('https://interno/financeiro-interno');
      // Escopo derivado do ambiente, nunca do corpo ou parâmetro fornecido pelo cliente.
      interno.searchParams.set('escopo',url.origin===new URL(CATALOGO_CANONICO).origin?'real':'teste');
      for(const campo of ['mes','pagina','registro'])if(url.searchParams.has(campo))interno.searchParams.set(campo,url.searchParams.get(campo));
      try{return await fila(env).fetch(new Request(interno,{method:request.method,body:request.method==='POST'?request.body:undefined,duplex:'half'}));}
      catch{return new Response('Painel financeiro indisponível.',{status:503});}
    }
    if (path === '/api/divulgacao') {
      if(request.method!=='GET')return new Response(null,{status:405});
      try{return await fila(env).fetch(new Request('https://interno/divulgacao-painel'));}
      catch{return new Response('Painel indisponível.',{status:503});}
    }
    if (path === '/api/status') {
      if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
      const publico={robo:'Radar Afiliados',versao:VERSION,servidor:'online',revisao:'painel-direto'};
      return Response.json(statusPrivado?{...publico,modo:ativo(env)?'produção':'teste',divulgacaoAutomatica:ativo(env),painelConfigurado:!!chaveAdmin(env),shopee:statusShopee(env).estado}:publico);
    }
    if (path === '/api/selecao/preview') {
      if (request.method !== 'POST') return new Response(null,{status:405});
      try {
        const body=await lerJsonLimitado(request,128000);
        return Response.json(selecionarOfertas(body.itens,{limit:body.limit??10,jaPublicados:body.jaPublicados??[]}),{headers:{'Cache-Control':'no-store'}});
      } catch(e) {return respostaEntrada(e);}
    }
    if (path === '/api/shopee/fluxo') {
      if (!['GET','POST'].includes(request.method))return new Response(null,{status:405});
      try{return await fila(env).fetch(new Request('https://interno/shopee-fluxo',{method:request.method}));}
      catch{return new Response('Fila indisponível.',{status:503});}
    }
    if (path === '/api/shopee/status' || path === '/api/shopee/teste' || path === '/api/shopee/captacao' || path === '/api/shopee/link') {
      if (path === '/api/shopee/status' && request.method === 'GET')
        return Response.json(statusShopee(env),{headers:{'Cache-Control':'no-store'}});
      if (path === '/api/shopee/teste' && request.method === 'POST') {
        if (statusShopee(env).estado==='pronto_para_validar'){const limite=await limitarOperacao(env,'shopee-teste');if(limite)return limite;}
        return Response.json(await testarShopee(env),{headers:{'Cache-Control':'no-store'}});
      }
      if (path === '/api/shopee/captacao' && request.method === 'POST') {
        if(statusShopee(env).estado==='pronto_para_validar'&&env.SHOPEE_CAPTACAO_ENABLED==='true'){const limite=await limitarOperacao(env,'shopee-captacao');if(limite)return limite;}
        return Response.json(await captarShopee(env),{headers:{'Cache-Control':'no-store'}});
      }
      if (path === '/api/shopee/link' && request.method === 'POST') {
        try {
          const entrada=await lerJsonLimitado(request,4000);
          if(typeof entrada?.produto!=='string') throw Error();
          if(statusShopee(env).estado==='pronto_para_validar'&&env.SHOPEE_LINKS_ENABLED==='true'){const limite=await limitarOperacao(env,'shopee-link');if(limite)return limite;}
          return Response.json(await gerarLinkShopee(env,entrada.produto),{headers:{'Cache-Control':'no-store'}});
        }catch(e){return respostaEntrada(e);}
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
    if (path === '/api/teste-telegram') {
      if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
      if(!env.TELEGRAM_BOT_TOKEN)return Response.json({estado:'credenciais_pendentes',chamada:false});
      const limite=await limitarOperacao(env,'telegram-teste');if(limite)return limite;
      return Response.json(await executarRadar(env));
    }
    if (path === '/api/ofertas' || path === '/api/rascunhos') {
      if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405});
      try { return await fila(env).fetch(new Request('https://interno'+path,{method:request.method,body:request.method==='POST'?request.body:undefined,duplex:'half'})); }
      catch { return new Response('Fila indisponível.',{status:503}); }
    }
    if (!['/','/index.html','/privacidade.html'].includes(path)) return new Response(null,{status:404});
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    return env.ASSETS.fetch(request);
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    try{
      const resposta=reforcarResposta(await rotear(request,env),path);
      // Apenas o catálogo público pode ser indexado; robots.txt não é controle de acesso.
      if(!['/ofertas','/ofertas/'].includes(path)){
        resposta.headers.set('X-Robots-Tag','noindex, follow');
      }
      return resposta;
    }
    catch{return reforcarResposta(new Response('Serviço temporariamente indisponível.',{status:503}),path);}
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fila(env).fetch('https://interno/cron').then(res=>{
      if (!res.ok) throw Error('Falha na fila');
    }));
  }
};


