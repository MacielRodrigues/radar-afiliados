import {CARTAO} from "./cartao.js";
import {buscarAutorizado,categoriaValida,configurada,conectar,conferirItem} from './captura.js';
import { linkML, fotoValida, intervalo, proximaJanela } from "./public/mercado.js";
const VERSION = "1.7.0";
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

const chaveAdmin = env => env.RADAR_ADMIN ?? env.Radar_admin_key ?? env.RADAR_ADMIN_KEY;
const ativo = env => env.PUBLICAR === "true" && !!env.TELEGRAM_BOT_TOKEN && !!chaveAdmin(env);

function oferta(body) {
  const titulo = body.titulo.trim();
  const url = new URL(body.link);
  const horario = Date.parse(body.horario);
  if (!titulo || titulo.length > 240 || /[\r\n]/.test(titulo) ||
      url.protocol !== "https:" || url.username || url.password ||
      url.href.length > 1500 || !Number.isFinite(horario)) throw Error();
  const foto=body.foto || '';
  if (typeof foto !== 'string' || !fotoValida(foto) || (foto && titulo.length+url.href.length>950)) throw Error();
  return [titulo, url.href, horario, foto];
}

export class Fila {
  constructor(ctx, env) {
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ofertas(
      id INTEGER PRIMARY KEY, titulo TEXT, link TEXT UNIQUE, horario INTEGER,
      estado TEXT DEFAULT 'agendada', tentativas INTEGER DEFAULT 0,
      erro TEXT, atualizado INTEGER, real_envio INTEGER)`);
    if (!this.sql.exec('PRAGMA table_info(ofertas)').toArray().some(c=>c.name==='foto'))
      this.sql.exec("ALTER TABLE ofertas ADD COLUMN foto TEXT DEFAULT ''");
    this.sql.exec('CREATE TABLE IF NOT EXISTS controle(id INTEGER PRIMARY KEY, pausa INTEGER, ultimo INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS autorizacao(id INTEGER PRIMARY KEY,cliente TEXT,versao TEXT,acesso TEXT,renovacao TEXT,expira INTEGER)');
    this.sql.exec("CREATE TABLE IF NOT EXISTS fonte(id INTEGER PRIMARY KEY,categoria TEXT,tentativa INTEGER,sucesso INTEGER,erro TEXT,resultado TEXT)");
    this.sql.exec("INSERT OR IGNORE INTO fonte(id,categoria,resultado) VALUES(1,'','{}')");
    this.sql.exec('INSERT OR IGNORE INTO controle VALUES(1,0,-1)');
    const colunas=this.sql.exec('PRAGMA table_info(ofertas)').toArray();
    if(!colunas.some(c=>c.name==='anuncio')) this.sql.exec('ALTER TABLE ofertas ADD COLUMN anuncio TEXT');
    if(!colunas.some(c=>c.name==='preco')) this.sql.exec('ALTER TABLE ofertas ADD COLUMN preco INTEGER');
    this.sql.exec('CREATE TABLE IF NOT EXISTS revisoes(oferta INTEGER, momento INTEGER, motivo TEXT, preco INTEGER, horario INTEGER)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS historico_revisao ON revisoes(oferta)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS conexao(id INTEGER PRIMARY KEY,estado TEXT,verifier TEXT,sessao TEXT,expira INTEGER)');
    this.sql.exec("CREATE INDEX IF NOT EXISTS agenda ON ofertas(estado, horario)");
  }

  fonte(){
    const {categoria,tentativa,sucesso,erro,resultado}=this.sql.exec('SELECT * FROM fonte').toArray()[0];
    return {categoria,tentativa,sucesso,erro,configurada:configurada(this.env,this.sql),
      ...JSON.parse(resultado)};
  }

  async capturar(manual=false){
    const fonte=this.fonte(), agora=Date.now();
    if(!fonte.configurada || !fonte.categoria || this.controle().pausa || this.buscando) return;
    if(fonte.tentativa && agora-fonte.tentativa < (manual?60000:21600000)) return;
    this.buscando=true;
    this.sql.exec("UPDATE fonte SET tentativa=?,erro='Consulta interrompida'",agora);
    try{
      const dados=await buscarAutorizado(fonte.categoria,this.env,this.sql);
      this.sql.exec('UPDATE fonte SET sucesso=?,erro=NULL,resultado=?',Date.now(),JSON.stringify(dados));
    }catch(e){
      const erro=({401:'Autorização expirada ou inválida',403:'Acesso negado pela API',404:'Categoria indisponível',429:'Limite de consultas atingido'})[e.status] || 'Não foi possível atualizar os produtos';
      this.sql.exec('UPDATE fonte SET erro=?',erro);
    }finally{this.buscando=false;}
  }

  async catalogo(request){
    if(request.method==='POST'){
      const dados=await request.json().catch(()=>null);
      if(!dados || (dados.categoria!=='' && !categoriaValida(dados.categoria)))
        return new Response('Informe uma categoria como MLB432825.',{status:400});
      if(this.buscando) return new Response('Busca em curso.',{status:409});
      const fonte=this.fonte();
      if(dados.categoria && fonte.tentativa && Date.now()-fonte.tentativa<60000)
        return new Response('Aguarde um minuto entre buscas.',{status:429});
      if(fonte.categoria!==dados.categoria)
        this.sql.exec("UPDATE fonte SET categoria=?,sucesso=NULL,erro=NULL,resultado='{}'",dados.categoria);
      await this.capturar(true);
    }
    return Response.json({...this.fonte(),pausada:!!this.controle().pausa,buscando:!!this.buscando},
      {headers:{'Cache-Control':'no-store'}});
  }

  controle() {
    return this.sql.exec('SELECT pausa,ultimo FROM controle WHERE id=1').toArray()[0];
  }

  async processar() {
    const now = Date.now();
    const sql = this.sql;
    sql.exec("UPDATE ofertas SET estado='incerta', erro='Envio interrompido' WHERE estado='enviando' AND atualizado < ?", now-300000);
    const slot = Math.floor(now/intervalo)*intervalo;
    const {pausa,ultimo} = this.controle();
    if (pausa || ultimo>=slot || proximaJanela(slot)!==slot) return;
    const publicar = ativo(this.env);
    const item = sql.exec(`UPDATE ofertas SET estado=CASE WHEN real_envio AND ? THEN 'enviando' ELSE 'simulada' END, atualizado=?, tentativas=tentativas+real_envio*?
      WHERE id=(SELECT id FROM ofertas WHERE estado='agendada' AND horario<=?
      ORDER BY horario,id LIMIT 1) RETURNING *`, +publicar, now, +publicar, now).toArray()[0];
    if (!item) return;
    sql.exec('UPDATE controle SET ultimo=? WHERE id=1',slot);
    const preco=item.preco?' • R$ '+(item.preco/100).toFixed(2).replace('.',','):'';
    const text = item.titulo+preco + "\n\nLink de afiliado • Posso receber comissão\n" + item.link;
    if (item.estado === 'simulada') return;
    let motivo;
    try {
      motivo=linkML(item.link)?await conferirItem(this.env,sql,item.anuncio,item.preco):'Link não verificado';
    } catch { motivo='Falha ao verificar preço e estoque'; }
    if(motivo || this.controle().pausa){
      sql.exec("UPDATE ofertas SET estado=?,erro=?,tentativas=tentativas-1,atualizado=? WHERE id=?",
        motivo?'revisar':'agendada',motivo || null,Date.now(),item.id);
      return;
    }
    let estado = 'incerta', erro = 'Confira o canal antes de reenviar', horario = item.horario;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.env.TELEGRAM_BOT_TOKEN}/${item.foto?'sendPhoto':'sendMessage'}`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(item.foto ? {chat_id:CHAT_ID,photo:item.foto,caption:text} : {chat_id:CHAT_ID,text}), signal:AbortSignal.timeout(12000)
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
      await Promise.all([this.processar(),this.capturar()]);
      return new Response(null,{status:204});
    }
    const url = new URL(request.url);
    if (url.pathname==='/oauth/callback' || url.pathname==='/api/conectar') return conectar(request,this.env,this.sql);
    if (url.pathname==='/api/cancelar') {
      if(request.method!=='POST')return new Response(null,{status:405});
      const id=(await request.json().catch(()=>null))?.id;
      if(!Number.isSafeInteger(id))return new Response('Oferta inválida',{status:400});
      const alterada=this.sql.exec("UPDATE ofertas SET estado='cancelada',atualizado=? WHERE id=? AND estado='agendada' RETURNING id",Date.now(),id).toArray();
      return new Response(null,{status:alterada.length?204:409});
    }
    if (url.pathname === '/api/catalogo') return this.catalogo(request);
    if (url.pathname === '/api/controle') {
      if (request.method !== 'POST') return new Response(null,{status:405});
      const body=await request.json().catch(()=>null);
      if(typeof body?.pausa !== 'boolean') return new Response('Controle inválido',{status:400});
      this.sql.exec('UPDATE controle SET pausa=? WHERE id=1', +body.pausa);
    } else if (request.method === 'POST') {
      let valores,body;
      const simulacao = new URL(request.url).pathname === "/api/mercado-simulacao";
      try { body=await request.json(); valores=oferta(body); }
      catch { return new Response('Confira título, URL HTTPS, imagem e data.',{status:400}); }
      if (simulacao && !linkML(valores[1])) return new Response("Link inválido",{status:400});
      const real=!simulacao && ativo(this.env);
      const anuncio=String(body.anuncio||'').trim().toUpperCase();
      const bruto=String(body.preco||'').trim().replace(',','.');
      const preco=/^\d{1,8}(?:\.\d{1,2})?$/.test(bruto)?Math.round(Number(bruto)*100):null;
      if(real && (!linkML(valores[1]) || !categoriaValida(anuncio) || !preco || body.confirmado!=='sim' || !configurada(this.env,this.sql)))
        return new Response('Confira conexão com a API, link meli.la, código MLB, preço e confirmação.',{status:400});
      if(body.revisao){
        const id=Number(body.revisao);
        if(simulacao || !Number.isSafeInteger(id))return new Response('Revisão inválida',{status:400});
        const anterior=this.sql.exec("SELECT * FROM ofertas WHERE id=? AND estado='revisar' AND link=?",id,valores[1]).toArray()[0];
        if(!anterior || !real) return new Response('Revisão indisponível ou link alterado.',{status:409});
        this.sql.exec('INSERT INTO revisoes VALUES(?,?,?,?,?)',id,Date.now(),anterior.erro,anterior.preco,anterior.horario);
        this.sql.exec("UPDATE ofertas SET titulo=?,horario=?,foto=?,atualizado=?,anuncio=?,preco=?,estado='agendada',erro=NULL WHERE id=?",
          valores[0],valores[2],valores[3],Date.now(),anuncio,preco,id);
      } else {
      const result = this.sql.exec(`INSERT INTO ofertas(titulo,link,horario,foto,atualizado,real_envio,anuncio,preco)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(link) DO NOTHING RETURNING id`, ...valores, Date.now(), +real, anuncio, preco);
      if (!result.toArray().length) return new Response('Link já cadastrado.',{status:409});
      }
    }
    const rows = query => this.sql.exec(query).toArray();
    return Response.json({
      ativo:ativo(this.env), pausada:!!this.controle().pausa,
      totais:rows('SELECT estado,count(*) AS total FROM ofertas GROUP BY estado'),
      ofertas:this.sql.exec('SELECT id,CASE WHEN estado=\'revisar\' THEN link END AS link,(SELECT count(*) FROM revisoes WHERE oferta=ofertas.id) AS revisoes,anuncio,preco,titulo,horario,estado,tentativas,erro,atualizado,foto,real_envio FROM ofertas ORDER BY atualizado DESC,id DESC LIMIT 50 OFFSET ?',Math.max(0,parseInt(url.searchParams.get('pagina'),10)||0)*50).toArray()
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
    if(path==='/oauth/callback' && request.method==='GET' && chaveAdmin(env))
      return fila(env).fetch(request);
    if (['/api/conectar','/api/cancelar','/api/canal-teste'].includes(path) || path === "/api/catalogo"  || path === "/api/controle" || path === "/api/ofertas" || path === "/api/mercado-simulacao") {
      if (!chaveAdmin(env) || request.headers.get('Authorization') !== 'Bearer '+chaveAdmin(env))
        return new Response('Acesso negado. Confira a chave do painel.',{status:401});
      if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405});
      if(path==='/api/canal-teste')return testarCanal(request,env);
      try { return await fila(env).fetch(request); }
      catch { return new Response('Fila indisponível.',{status:503}); }
    }
    if (!["/","/index.html","/mercado.js"].includes(path)) return new Response(null,{status:404});
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fila(env).fetch('https://interno/cron').then(res=>{
      if (!res.ok) throw Error('Falha na fila');
    }));
  }
};

// Só envia o cartão de diagnóstico fixo para um canal privado distinto.
async function testarCanal(request,env){
  const chat_id=env.TELEGRAM_TEST_CHAT_ID;
  if(request.method!=='POST' || request.headers.get('X-Radar-Teste')!=='confirmado')
    return new Response('Confirme o teste no painel.',{status:400});
  if(ativo(env) || !env.TELEGRAM_BOT_TOKEN || !/^-100\d+$/.test(chat_id) || String(chat_id)===String(CHAT_ID))
    return new Response('Configure um canal privado de teste separado e mantenha o modo de simulação.',{status:409});
  try{
    const api='https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/';
    const info=await (await fetch(api+'getChat',{method:'POST',body:new URLSearchParams({chat_id}),signal:AbortSignal.timeout(7000)})).json();
    if(!info.ok || info.result?.type!=='channel' || String(info.result.id)!==chat_id || info.result.username || info.result.active_usernames?.length)
      return new Response('Não foi possível confirmar o canal privado.',{status:409});
    const form=new FormData();
    form.append('chat_id',chat_id);
    form.append('caption','TESTE • Radar Afiliados 1.7.0 • Sem oferta ou link comercial.');
    const bytes=Uint8Array.from(atob(CARTAO),c=>c.charCodeAt(0));
    form.append('photo',new Blob([bytes],{type:'image/png'}),'teste.png');
    const result=await (await fetch(api+'sendPhoto',{method:'POST',body:form,signal:AbortSignal.timeout(12000)})).json();
    if(result.ok && result.result?.message_id)return new Response('Teste entregue no canal privado.');
  }catch{}
  return new Response('Entrega não confirmada. Confira o canal antes de repetir.',{status:502});
}
