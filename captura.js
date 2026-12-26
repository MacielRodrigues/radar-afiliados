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
      itens.push({id,tipo:type,nome:nome.trim().slice(0,120),preco,anterior,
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

const versao = env => String(env.MELI_AUTH_VERSION || '1');
function credencial(env,sql) {
  if (!env.MELI_CLIENT_ID || !env.MELI_CLIENT_SECRET) return;
  return sql.exec('SELECT acesso,renovacao,expira FROM autorizacao WHERE cliente=? AND versao=?',
    String(env.MELI_CLIENT_ID),versao(env)).toArray()[0];
}
export function configurada(env,sql){
  return !!(env.MELI_ACCESS_TOKEN || credencial(env,sql) ||
    (env.MELI_CLIENT_ID && env.MELI_CLIENT_SECRET && env.MELI_REFRESH_TOKEN));
}

async function trocar(env,sql,campos){
  const resposta=await fetch('https://api.mercadolibre.com/oauth/token',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
    body:new URLSearchParams({client_id:env.MELI_CLIENT_ID,client_secret:env.MELI_CLIENT_SECRET,...campos})
  });
  if(!resposta.ok) throw Object.assign(new Error('Falha de autorização'),{status:resposta.status===400?401:resposta.status});
  const dados=await resposta.json();
  if(!dados.access_token || !dados.refresh_token || !(dados.expires_in>0)) throw Error('Resposta OAuth inválida');
  sql.exec('INSERT OR REPLACE INTO autorizacao VALUES(1,?,?,?,?,?)',String(env.MELI_CLIENT_ID),versao(env),
    dados.access_token,dados.refresh_token,Date.now()+dados.expires_in*1000);
  return dados.access_token;
}

const trocas=new WeakMap();
async function autorizado(env,sql,executar){
  const salvo=credencial(env,sql);
  if(!salvo && !(env.MELI_CLIENT_ID && env.MELI_CLIENT_SECRET && env.MELI_REFRESH_TOKEN)){
    if(!env.MELI_ACCESS_TOKEN) throw Error('API não configurada');
    return executar(env.MELI_ACCESS_TOKEN);
  }
  if(salvo && salvo.expira>Date.now()){
    try {return await executar(salvo.acesso);}
    catch(e){if(e.status!==401) throw e;}
  }
  const atual=credencial(env,sql);
  if(atual && atual.acesso!==salvo?.acesso) return executar(atual.acesso);
  if(!trocas.has(sql)) trocas.set(sql,trocar(env,sql,{
    grant_type:'refresh_token',refresh_token:atual?.renovacao || env.MELI_REFRESH_TOKEN
  }).finally(()=>trocas.delete(sql)));
  return executar(await trocas.get(sql));
}
export const buscarAutorizado=(categoria,env,sql)=>autorizado(env,sql,token=>buscar(categoria,token));

export async function conferirItem(env,sql,id,centavos){
  if(!categoriaValida(id) || !Number.isSafeInteger(centavos) || centavos<=0) return 'Anúncio ou preço inválido';
  const p=await autorizado(env,sql,t=>consultar('items/'+id,t));
  if(p.id!==id || p.status!=='active' || !(p.available_quantity>0)) return 'Estoque ou anúncio não confirmado';
  if(p.currency_id!=='BRL' || !Number.isFinite(p.price) || Math.round(p.price*100)!==centavos)
    return 'Preço alterado ou indisponível';
  return null;
}

const aleatorio=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
export async function conectar(req,env,sql){
  const url=new URL(req.url), retorno=env.MELI_REDIRECT_URI;
  const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
  const erro=(msg,status=400)=>new Response(msg,{status,headers});
  if(!env.MELI_CLIENT_ID || !env.MELI_CLIENT_SECRET || retorno!==url.origin+'/oauth/callback' || url.protocol!=='https:')
    return erro('Configure o aplicativo e a URL de retorno deste ambiente na Cloudflare.',503);
  if(url.pathname==='/api/conectar' && req.method==='POST'){
    const state=aleatorio(),verifier=aleatorio(),sessao=aleatorio();
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    const challenge=btoa(String.fromCharCode(...new Uint8Array(hash))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
    sql.exec('INSERT OR REPLACE INTO conexao VALUES(1,?,?,?,?)',state,verifier,sessao,Date.now()+600000);
    const params=new URLSearchParams({response_type:'code',client_id:env.MELI_CLIENT_ID,redirect_uri:retorno,
      state,code_challenge:challenge,code_challenge_method:'S256'});
    headers['Set-Cookie']='__Host-radar='+sessao+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600';
    return Response.json({url:'https://auth.mercadolivre.com.br/authorization?'+params},{headers});
  }
  const code=url.searchParams.get('code');
  const sessao=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-radar=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!sessao || !code || req.method!=='GET' || url.pathname!=='/oauth/callback')return erro('Conexão não confirmada.');
  const desafio=sql.exec('DELETE FROM conexao WHERE estado=? AND sessao=? AND expira>? RETURNING verifier',
    url.searchParams.get('state'),sessao,Date.now()).toArray()[0];
  if(!desafio || trocas.has(sql))return erro('Sessão expirada. Reinicie pelo painel.');
  headers['Set-Cookie']='__Host-radar=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';
  try{
    await trocar(env,sql,{grant_type:'authorization_code',code,redirect_uri:retorno,code_verifier:desafio.verifier});
    return new Response(null,{status:303,headers:{...headers,Location:'/?conectado=1'}});
  }catch{return erro('Não foi possível conectar. Confira a permissão offline e reinicie pelo painel.');}
}
