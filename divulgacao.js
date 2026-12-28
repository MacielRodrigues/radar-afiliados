// Campanhas próprias. Não coleta usuários, não pesquisa grupos privados,
// não envia mensagens diretas, nem publica em destinos sem consentimento.
import {dataBrasilia} from './monitor.js';
export const CANAL='https://t.me/radarofertasbrasil277';
const CANAL_OFERTAS='-1005761750533';
const DIA=86400000;
const campanhas=[
  {id:'telegram-parcerias',canal:'Telegram',publico:'Comunidades de ofertas que autorizem divulgação',chamada:'🔎 Quer acompanhar ofertas em um só lugar? Entre no Radar Ofertas Brasil e confira produtos selecionados.',acao:'Parcerias autorizadas'},
  {id:'whatsapp-status',canal:'WhatsApp',publico:'Contatos que optaram por acompanhar ofertas',chamada:'🛒 Confira as ofertas do Radar Ofertas Brasil no Telegram. Você escolhe quando entrar e o que comprar.',acao:'Status próprio (sem disparos)'},
  {id:'instagram-bio',canal:'Instagram',publico:'Seguidores interessados em economia e compras',chamada:'💡 Gostou de descobrir ofertas? Acompanhe o Radar Ofertas Brasil no Telegram.',acao:'Bio e stories próprios'},
  {id:'site-proprio',canal:'Site',publico:'Leitores de páginas próprias sobre compras e economia',chamada:'📱 Veja ofertas selecionadas no nosso canal Radar Ofertas Brasil.',acao:'Link em página própria'},
  {id:'facebook-proprio',canal:'Facebook',publico:'Seguidores de página própria ou grupos que permitam divulgação',chamada:'🔔 Conheça o Radar Ofertas Brasil no Telegram e acompanhe as ofertas quando quiser.',acao:'Página própria ou parceria autorizada'},
  {id:'catalogo-whatsapp',canal:'WhatsApp',publico:'Contatos que escolheram acompanhar ofertas',chamada:'Confira o catálogo atualizado do Radar Ofertas Brasil, sem precisar instalar nada.',acao:'Status próprio · catálogo',destino:'/ofertas'},
  {id:'catalogo-instagram',canal:'Instagram',publico:'Seguidores interessados em compras e economia',chamada:'Veja os produtos publicados recentemente no nosso catálogo Radar Ofertas Brasil.',acao:'Bio e stories próprios · catálogo',destino:'/ofertas'},
  {id:'catalogo-site',canal:'Site',publico:'Leitores de páginas próprias',chamada:'Confira as ofertas recentes do Radar Ofertas Brasil e visite as lojas pelos links oficiais.',acao:'Página própria · catálogo',destino:'/ofertas'},
  {id:'catalogo-tiktok',canal:'TikTok',publico:'Pessoas interessadas em ofertas que acompanham o perfil próprio',chamada:'Quer descobrir ofertas sem perder tempo? Confira o catálogo do Radar Ofertas Brasil. Visite as lojas pelos links oficiais.',acao:'Perfil e vídeos próprios · catálogo',destino:'/ofertas'},
  {id:'catalogo-facebook',canal:'Facebook',publico:'Seguidores da página própria ou comunidades que permitem a divulgação',chamada:'Encontre ofertas recentes e confira os preços nas lojas no catálogo do Radar Ofertas Brasil.',acao:'Página própria ou parceria autorizada · catálogo',destino:'/ofertas'}
];
const origemCatalogo={id:'catalogo-telegram',canal:'Site',acao:'Convite dentro do catálogo',destino:CANAL,interno:true};
const origemIndicacao={id:"indicacao-produto",canal:"Indicações",acao:"Compartilhamento voluntário de ofertas",destino:"/ofertas",interno:true};
const origens=[...campanhas,origemCatalogo,origemIndicacao];
const deslocarDia=(dia,n)=>new Date(Date.parse(dia+'T00:00:00Z')+n*DIA).toISOString().slice(0,10);
const texto=(c,link)=>c.chamada+'\n\n'+link+'\n\nPodemos receber comissão por compras elegíveis. Preços e disponibilidade podem mudar.';
function basePublica(s){
  try{
    const u=new URL(s);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)return null;
    return u.origin;
  }catch{return null;}
}
function destinos(env){
  const raw=String(env.DIVULGACAO_TELEGRAM_CHAT_IDS||'');
  const ids=[...new Set(raw.split(',').map(x=>x.trim()).filter(x=>/^-100\d{6,18}$/.test(x)&&x!==CANAL_OFERTAS))];
  return ids.slice(0,10);
}
const enabled=env=>env.DIVULGACAO_PUBLICAR==='true'&&!!env.TELEGRAM_BOT_TOKEN&&
  !!(env.RADAR_ADMIN??env.Radar_admin_key??env.RADAR_ADMIN_KEY)&&!!basePublica(env.DIVULGACAO_BASE_URL)&&destinos(env).length>0;
export class Divulgacao {
  constructor(sql,env){
    this.sql=sql;this.env=env;
    sql.exec('CREATE TABLE IF NOT EXISTS divulgacao_cliques(campanha TEXT PRIMARY KEY, total INTEGER NOT NULL DEFAULT 0)');
    sql.exec('CREATE TABLE IF NOT EXISTS divulgacao_dia(campanha TEXT NOT NULL,dia TEXT NOT NULL,total INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(campanha,dia))');
    sql.exec('CREATE INDEX IF NOT EXISTS divulgacao_por_dia ON divulgacao_dia(dia)');
    sql.exec('CREATE TABLE IF NOT EXISTS divulgacao_medicao(id INTEGER PRIMARY KEY CHECK(id=1),inicio TEXT NOT NULL)');
    sql.exec('INSERT INTO divulgacao_medicao(id,inicio) VALUES(1,?) ON CONFLICT(id) DO NOTHING',dataBrasilia(Date.now()));
    sql.exec('CREATE TABLE IF NOT EXISTS divulgacao_envios(destino TEXT PRIMARY KEY, campanha TEXT NOT NULL, estado TEXT NOT NULL, atualizado INTEGER NOT NULL)');
  }
  limparMedicao(agora=Date.now()){
    const dia=dataBrasilia(agora);
    if(this.ultimoDiaLimpeza===dia)return;
    this.sql.exec('DELETE FROM divulgacao_dia WHERE dia<?',deslocarDia(dia,-90));
    this.ultimoDiaLimpeza=dia;
  }
  desempenho(agora=Date.now()){
    const hoje=dataBrasilia(agora),inicio=deslocarDia(hoje,-6),anterior=deslocarDia(hoje,-13);
    const desde=this.sql.exec('SELECT inicio FROM divulgacao_medicao WHERE id=1').toArray()[0]?.inicio??hoje;
    const linhas=this.sql.exec('SELECT campanha,dia,total FROM divulgacao_dia WHERE dia>=? AND dia<=?',anterior,hoje).toArray();
    const porOrigem=origens.map(o=>{
      const r=linhas.filter(x=>x.campanha===o.id);
      return {id:o.id,canal:o.canal,acao:o.acao,semana:r.filter(x=>x.dia>=inicio).reduce((n,x)=>n+x.total,0),
        anterior:r.filter(x=>x.dia<inicio).reduce((n,x)=>n+x.total,0)};
    });
    const canais=[...new Set(origens.map(o=>o.canal))].map(canal=>{
      const x=porOrigem.filter(o=>o.canal===canal);
      return {canal,semana:x.reduce((n,o)=>n+o.semana,0),anterior:x.reduce((n,o)=>n+o.anterior,0)};
    }).sort((a,b)=>b.semana-a.semana||a.canal.localeCompare(b.canal));
    const dias=Array.from({length:7},(_,i)=>{
      const dia=deslocarDia(inicio,i);return {dia,total:dia<desde?null:linhas.filter(x=>x.dia===dia).reduce((n,x)=>n+x.total,0)};
    });
    return {desde,hoje,inicio,anterior,coberturaAtual:desde<inicio,coberturaAnterior:desde<anterior,canais,porOrigem,dias,
      semana:canais.reduce((n,o)=>n+o.semana,0),semanaAnterior:canais.reduce((n,o)=>n+o.anterior,0)};
  }
  painel(agora=Date.now()){
    const cliques=new Map(this.sql.exec('SELECT campanha,total FROM divulgacao_cliques').toArray().map(x=>[x.campanha,x.total]));
    const envios=this.sql.exec('SELECT estado,count(*) AS total FROM divulgacao_envios GROUP BY estado').toArray();
    const lista=campanhas.map(c=>({...c,caminho:'/r/'+c.id,cliques:cliques.get(c.id)||0}));
    const total=lista.reduce((n,c)=>n+c.cliques,0)+(cliques.get(origemCatalogo.id)||0)+(cliques.get(origemIndicacao.id)||0);
    return {canal:CANAL,automatico:enabled(this.env),destinosAutorizados:destinos(this.env).length,cliques:total,
      campanhas:lista,envios,desempenho:this.desempenho(agora),indicacoes:cliques.get(origemIndicacao.id)||0,conviteCatalogo:cliques.get(origemCatalogo.id)||0,recomendacao:total===0?'Comece com uma publicação própria ou parceria autorizada.':
      'Consulte os acessos recentes por canal. Acessos podem incluir robôs e prévias, não representam inscritos únicos ou vendas.'};
  }
  redirecionar(id,method,agora=Date.now(),oferta=null){
    const campanha=origens.find(c=>c.id===id);
    if(!campanha)return new Response('Campanha não encontrada.',{status:404});
    if(!['GET','HEAD'].includes(method))return new Response(null,{status:405});
    if(id===origemIndicacao.id&&(!Number.isSafeInteger(oferta)||oferta<1))return new Response('Indicação inválida.',{status:404});
    if(method==='GET'){
      this.sql.exec('INSERT INTO divulgacao_cliques(campanha,total) VALUES(?,1) ON CONFLICT(campanha) DO UPDATE SET total=total+1',id);
      try{
        this.sql.exec('INSERT INTO divulgacao_dia(campanha,dia,total) VALUES(?,?,1) ON CONFLICT(campanha,dia) DO UPDATE SET total=total+1',id,dataBrasilia(agora));
        this.limparMedicao(agora);
      }catch{console.log('Falha local na medição diária de campanhas');}
    }
    return new Response(null,{status:302,headers:{Location:id===origemIndicacao.id?'/ofertas?oferta='+oferta:campanha.destino||CANAL,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
  async executar(enviar=fetch,agora=Date.now()){
    try{this.limparMedicao(agora);}catch{console.log('Falha local na limpeza da medição diária');}
    if(!enabled(this.env))return {estado:'desativado',chamadas:0};
    const c=campanhas[0],sql=this.sql;
    const link=basePublica(this.env.DIVULGACAO_BASE_URL)+'/r/'+c.id;
    // Uma publicação por destino, no máximo uma reserva por dia globalmente.
    // Reserva antes da rede para impedir concorrência e repetições.
    let destino=null;
    for(const d of destinos(this.env)){
      const inserido=sql.exec(`INSERT INTO divulgacao_envios(destino,campanha,estado,atualizado)
        SELECT ?,?,'iniciado',? WHERE NOT EXISTS(SELECT 1 FROM divulgacao_envios WHERE atualizado>?)
        ON CONFLICT(destino) DO NOTHING RETURNING destino`,d,c.id,agora,agora-DIA).toArray().length;
      if(inserido){destino=d;break;}
    }
    if(!destino)return {estado:'sem_destino_novo_ou_intervalo',chamadas:0};
    let estado='incerto';
    try{
      const r=await enviar('https://api.telegram.org/bot'+this.env.TELEGRAM_BOT_TOKEN+'/sendMessage',{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(12000),
        body:JSON.stringify({chat_id:destino,text:texto(c,link),link_preview_options:{is_disabled:true}})});
      const j=await r.json();
      if(r.ok&&j.ok===true&&j.result?.message_id)estado='enviado';
      else if(r.status>=400&&r.status<500&&j.ok===false)estado='falhou';
    }catch{/* Não repetir um resultado incerto. */}
    sql.exec('UPDATE divulgacao_envios SET estado=?,atualizado=? WHERE destino=?',estado,Date.now(),destino);
    return {estado,chamadas:1};
  }
}
