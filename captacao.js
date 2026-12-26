import {statusShopee, assinarShopee} from './shopee.js';

// Contrato provisório: validar campos/unidades no portal brasileiro antes de ligar.
const URL_API='https://open-api.affiliate.shopee.com.br/graphql';
const LIMITE=20, MAX_PAGINAS=2;
const campos='itemId productName priceMin priceMax commissionRate sales ratingStar priceDiscountRate periodStartTime periodEndTime productLink offerLink';
function decimal(x){
  if(typeof x==='number') return Number.isFinite(x)?x:null;
  if(typeof x!=='string' || !/^\d+(\.\d+)?$/.test(x)) return null;
  const v=Number(x);return Number.isFinite(v)?v:null;
}
function faixa(x,min,max){const n=decimal(x);return n!==null && n>=min && n<=max?n:null;}
function id(x){if(typeof x==='number'&&!Number.isSafeInteger(x))return null;return /^\d{1,30}$/.test(String(x))?String(x):null;}
function link(x){
  if(typeof x!=='string'||x.length>1500)return null;
  try {
    const u=new URL(x);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
      (u.hostname==='shopee.com.br'||u.hostname.endsWith('.shopee.com.br')||u.hostname==='shope.ee')?u.href:null;
  } catch{return null;}
}
export function normalizarProduto(n,agora){
  if(!n || typeof n!=='object')return null;
  const itemId=id(n.itemId), titulo=typeof n.productName==='string'?n.productName.trim():null;
  const precoMin=faixa(n.priceMin,0.01,1e7),precoMax=faixa(n.priceMax,0.01,1e7);
  const inicio=faixa(n.periodStartTime,0,1e11),fim=faixa(n.periodEndTime,0,1e11);
  if(!itemId||!titulo||titulo.length>240||!precoMin||!precoMax||precoMax<precoMin||
    inicio===null||fim===null||inicio*1000>agora||fim*1000<=agora)return null;
  const produto=link(n.productLink), oferta=link(n.offerLink);
  if(!produto)return null;
  return {provedor:'shopee',id:itemId,titulo,precoMinInformado:precoMin,precoMaxInformado:precoMax,
    taxaComissaoInformada:faixa(n.commissionRate,0,100),descontoInformado:faixa(n.priceDiscountRate,0,100),
    vendidos:faixa(n.sales,0,1e9),avaliacao:faixa(n.ratingStar,0,5),
    produto,linkOfertaInformado:oferta,validade:fim*1000,consultadoEm:agora,
    estado:'aguarda_validacao',pendencias:['confirmar_unidades_e_desconto','confirmar_disponibilidade','confirmar_atribuicao_afiliada']};
}
export async function captarShopee(env,enviar=fetch,agora=Date.now()){
  const s=statusShopee(env);
  const base={provedor:'Shopee',modo:'preview',publicacao:false};
  if(s.estado!=='pronto_para_validar'||env.SHOPEE_CAPTACAO_ENABLED!=='true')
    return {...base,estado:s.estado==='pronto_para_validar'?'captacao_desativada':s.estado,chamadas:0,produtos:[]};
  let chamadas=0, recebidos=0, descartados=0, mais=false;
  const vistos=new Map(), bloqueados=new Set();
  const falha=(estado,http)=>({...base,estado,chamadas,recebidos,produtos:[],...(http?{http}:{})});
  try{
    for(let page=1;page<=MAX_PAGINAS;page++){
      const body=JSON.stringify({query:`query { productOfferV2(page:${page},limit:${LIMITE}) { nodes { ${campos} } pageInfo { hasNextPage } } }`});
      const authorization=await assinarShopee(String(env.SHOPEE_APP_ID),env.SHOPEE_APP_SECRET,body);
      chamadas++;
      const r=await enviar(URL_API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},
        body,redirect:'error',signal:AbortSignal.timeout(10000)});
      if(!r.ok)return falha(r.status===429?'limite':'erro_http',r.status);
      const j=await r.json(), data=j.data?.productOfferV2;
      if(j.errors?.length)return falha('erro_api');
      if(!Array.isArray(data?.nodes)||data.nodes.length>LIMITE||typeof data.pageInfo?.hasNextPage!=='boolean')
        return falha('resposta_invalida');
      for(const n of data.nodes){
        recebidos++;
        const produto=normalizarProduto(n,agora), chave=id(n?.itemId);
        if(!produto){
          descartados++;
          if(chave){bloqueados.add(chave);vistos.delete(chave);}
          continue;
        }
        if(bloqueados.has(produto.id)||vistos.has(produto.id)){descartados++;continue;}
        vistos.set(produto.id,produto);
      }
      mais=data.pageInfo.hasNextPage;
      if(!mais)break;
    }
    return {...base,estado:'captado_para_validacao',chamadas,recebidos,descartados,maisPaginas:mais,produtos:[...vistos.values()]};
  }catch{return falha('indisponivel');}
}
