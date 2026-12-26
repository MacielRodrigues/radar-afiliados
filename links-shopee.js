import {statusShopee, assinarShopee} from './shopee.js';
const API='https://open-api.affiliate.shopee.com.br/graphql';
const SUB_IDS=['radar','telegram'];
// Somente páginas diretas de produto. Não segue redirecionamentos nem aceita encurtadores como origem.
export function origemShopee(valor){
  if(typeof valor!=='string'||valor.length>1500)return null;
  try{
    const u=new URL(valor);
    if(u.protocol!=='https:'||u.username||u.password||u.port||
      !['shopee.com.br','www.shopee.com.br'].includes(u.hostname))return null;
    const m=u.pathname.match(/^\/product\/(\d{1,30})\/(\d{1,30})\/?$/)||
      u.pathname.match(/^\/[^/]+-i\.(\d{1,30})\.(\d{1,30})\/?$/);
    if(!m)return null;
    // Remove rastreamento anterior e parâmetros que possam alterar o destino.
    u.search='';u.hash='';
    return {url:u.href,lojaId:m[1],itemId:m[2]};
  }catch{return null;}
}
function linkCurto(valor){
  if(typeof valor!=='string'||valor.length>1500)return null;
  try{
    const u=new URL(valor);
    if(u.protocol!=='https:'||u.username||u.password||u.port||
      !['s.shopee.com.br','shope.ee'].includes(u.hostname)||
      !/^\/[A-Za-z0-9_-]{2,200}\/?$/.test(u.pathname)||u.search||u.hash)return null;
    return u.href;
  }catch{return null;}
}
export async function gerarLinkShopee(env,produto,enviar=fetch){
  const base={provedor:'Shopee',publicacao:false,chamada:false};
  const status=statusShopee(env);
  if(status.estado!=='pronto_para_validar')return {...base,estado:status.estado};
  if(env.SHOPEE_LINKS_ENABLED!=='true')return {...base,estado:'geracao_desativada'};
  const origem=origemShopee(produto);
  if(!origem)return {...base,estado:'origem_invalida'};
  const consulta='mutation { generateShortLink(input:{originUrl:'+JSON.stringify(origem.url)+
    ',subIds:'+JSON.stringify(SUB_IDS)+'}) { shortLink } }';
  const body=JSON.stringify({query:consulta});
  let chamada=false;
  try{
    const authorization=await assinarShopee(String(env.SHOPEE_APP_ID),env.SHOPEE_APP_SECRET,body);
    chamada=true;
    const r=await enviar(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},
      body,redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!r.ok)return {...base,chamada,estado:r.status===429?'limite':'erro_http',http:r.status};
    const j=await r.json();
    if(Array.isArray(j.errors)&&j.errors.length){
      const codigo=Number(j.errors[0]?.extensions?.code);
      return {...base,chamada,estado:codigo===10030?'limite':'erro_api'};
    }
    const link=linkCurto(j.data?.generateShortLink?.shortLink);
    if(!link)return {...base,chamada,estado:'resposta_invalida'};
    return {...base,chamada,estado:'gerado_aguarda_validacao',itemId:origem.itemId,lojaId:origem.lojaId,
      link,subIds:[...SUB_IDS]};
  }catch{return {...base,chamada,estado:'indisponivel'};}
}
