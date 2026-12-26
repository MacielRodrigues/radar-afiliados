// Campanhas próprias. Não coleta usuários, não pesquisa grupos privados,
// não envia mensagens diretas, nem publica em destinos sem consentimento.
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
  {id:'catalogo-site',canal:'Site',publico:'Leitores de páginas próprias',chamada:'Confira as ofertas recentes do Radar Ofertas Brasil e visite as lojas pelos links oficiais.',acao:'Página própria · catálogo',destino:'/ofertas'}
];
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
    sql.exec('CREATE TABLE IF NOT EXISTS divulgacao_envios(destino TEXT PRIMARY KEY, campanha TEXT NOT NULL, estado TEXT NOT NULL, atualizado INTEGER NOT NULL)');
  }
  painel(){
    const cliques=new Map(this.sql.exec('SELECT campanha,total FROM divulgacao_cliques').toArray().map(x=>[x.campanha,x.total]));
    const envios=this.sql.exec('SELECT estado,count(*) AS total FROM divulgacao_envios GROUP BY estado').toArray();
    const lista=campanhas.map(c=>({...c,caminho:'/r/'+c.id,cliques:cliques.get(c.id)||0}));
    const total=lista.reduce((n,c)=>n+c.cliques,0);
    const lider=[...lista].sort((a,b)=>b.cliques-a.cliques)[0];
    return {canal:CANAL,automatico:enabled(this.env),destinosAutorizados:destinos(this.env).length,cliques:total,
      campanhas:lista,envios,recomendacao:total===0?'Comece com uma publicação própria ou parceria autorizada.':
      lider.canal+' tem mais acessos registrados ('+lider.cliques+'). Avalie a qualidade antes de priorizar; cliques não representam inscritos únicos ou vendas.'};
  }
  redirecionar(id,method){
    const campanha=campanhas.find(c=>c.id===id);
    if(!campanha)return new Response('Campanha não encontrada.',{status:404});
    if(!['GET','HEAD'].includes(method))return new Response(null,{status:405});
    if(method==='GET')this.sql.exec('INSERT INTO divulgacao_cliques(campanha,total) VALUES(?,1) ON CONFLICT(campanha) DO UPDATE SET total=total+1',id);
    return new Response(null,{status:302,headers:{Location:campanha.destino||CANAL,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
  async executar(enviar=fetch,agora=Date.now()){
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
