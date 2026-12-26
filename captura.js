import {fotoValida} from './public/mercado.js';

export const categoriaValida = id => typeof id==='string' && /^MLB\d{1,12}$/.test(id);

async function consultar(caminho, token) {
  const resposta=await fetch('https://api.mercadolibre.com/'+caminho,{
    headers:{Authorization:'Bearer '+token,Accept:'application/json'},
    redirect:'error', signal:AbortSignal.timeout(5000)
  });
  if(!resposta.ok) throw Object.assign(new Error('API indisponível'),{status:resposta.status});
  return resposta.json();
}

export async function buscar(categoria, token){
  if(!token || !categoriaValida(categoria)) throw Error('Configuração ausente');
  const ranking=await consultar('highlights/MLB/category/'+categoria,token);
  if(!Array.isArray(ranking?.content)) throw Error('Resposta inesperada');
  const itens=[], vistos=new Set();
  let falhas=0;
  const caminhos=new Map([['ITEM','items'],['PRODUCT','products'],['USER_PRODUCT','user-products']]);
  for(const entrada of ranking.content.slice(0,20)){
    const {id,type,position}=entrada || {};
    const recurso=caminhos.get(type);
    if(!recurso || typeof id!=='string' || !/^MLBU?\d{1,20}$/.test(id)){falhas++;continue;}
    if(vistos.has(id)) continue;
    vistos.add(id);
    try{
      const p=await consultar(recurso+'/'+id,token);
      if(p.id!==id) throw Error('ID inválido');
      if((p.status && p.status!=='active') || p.available_quantity===0) continue;
      const nome=p.title || p.name || p.family_name;
      if(typeof nome!=='string'||!nome.trim()) throw Error('Sem nome');
      const foto=p.pictures?.[0]?.secure_url || p.pictures?.[0]?.url || p.secure_thumbnail;
      const preco=p.currency_id==='BRL' && Number.isFinite(p.price) && p.price>0 ? p.price : null;
      const anterior=preco && Number.isFinite(p.original_price) && p.original_price>preco ? p.original_price : null;
      itens.push({id,nome:nome.trim().slice(0,120),preco,anterior,
        posicao:Number.isInteger(position)?position:null,foto:foto && fotoValida(foto)?foto:''});
    }catch(e){
      if(e.status===401 || e.status===429 || !e.status || e.status>=500) throw e;
      falhas++;
    }
    if(itens.length===5) break;
  }
  if(!itens.length && falhas) throw Error('Detalhes indisponíveis');
  return {itens,falhas};
}

// Um único objeto controla a renovação. O Mercado Livre troca o refresh token a cada uso.
export async function buscarAutorizado(categoria,env,sql){
  const renovar=env.MELI_CLIENT_ID && env.MELI_CLIENT_SECRET && env.MELI_REFRESH_TOKEN;
  if(!renovar) return buscar(categoria,env.MELI_ACCESS_TOKEN);
  const cliente=String(env.MELI_CLIENT_ID);
  const versao=String(env.MELI_AUTH_VERSION || '1');
  const salvo=sql.exec('SELECT acesso,renovacao,expira FROM autorizacao WHERE cliente=? AND versao=?',cliente,versao).toArray()[0];
  if(salvo && salvo.expira>Date.now()){
    try { return await buscar(categoria,salvo.acesso); }
    catch(e){ if(e.status!==401) throw e; }
  }
  const resposta=await fetch('https://api.mercadolibre.com/oauth/token',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
    body:new URLSearchParams({grant_type:'refresh_token',client_id:cliente,
      client_secret:env.MELI_CLIENT_SECRET,refresh_token:salvo?.renovacao || env.MELI_REFRESH_TOKEN})
  });
  if(!resposta.ok) throw Object.assign(new Error('Falha de autorização'),{status:resposta.status===400?401:resposta.status});
  const dados=await resposta.json();
  if(!dados.access_token || !dados.refresh_token || !(dados.expires_in>0)) throw Error('Resposta OAuth inválida');
  sql.exec('INSERT OR REPLACE INTO autorizacao VALUES(1,?,?,?,?,?)',cliente,versao,
    dados.access_token,dados.refresh_token,Date.now()+dados.expires_in*1000);
  return buscar(categoria,dados.access_token);
}
