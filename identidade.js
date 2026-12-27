// Cloudflare Access authenticates the direct Worker invocation. Never trust identity headers.
const encoder = new TextEncoder();
const ROLES = new Set(['admin','operador','leitura']);
const READ = new Set(['/api/ofertas','/api/divulgacao','/api/status','/api/shopee/status','/api/tiktok/status','/api/lote-comercial-status','/api/teste-real-status','/api/shopee/fluxo']);
const denied = (status=401) => new Response(status===503?'Proteção indisponível.':status===429?'Limite temporário.':status===403?'Acesso não permitido.':'Autenticação necessária.',{status,headers:status===429?{'Retry-After':'60'}:{}});
export function modoIdentidade(env) {
  return env.RADAR_AUTH_MODE===undefined || env.RADAR_AUTH_MODE==='legacy' ? 'legacy' : env.RADAR_AUTH_MODE==='access' ? 'access' : 'invalid';
}
function usuarios(raw) {
  if(typeof raw!=='string'||raw.length>20000)return null;
  try {
    const list=JSON.parse(raw);
    if(!Array.isArray(list)||!list.length||list.length>100)return null;
    const map=new Map();
    for(const item of list){
      if(!item||typeof item.email!=='string'||item.email!==item.email.trim().toLowerCase()||item.email.length>254||!/^\S+@\S+\.\S+$/.test(item.email)||!ROLES.has(item.role)||map.has(item.email))return null;
      map.set(item.email,item.role);
    }
    return map;
  } catch {return null;}
}
export async function autorizarIdentidade(request,env,ctx,path,{painel=false}={}) {
  const aud=env.RADAR_ACCESS_AUD, roles=usuarios(env.RADAR_ACCESS_USERS);
  const secret=env.RADAR_ACCESS_RATE_SECRET;
  if(typeof aud!=='string'||!aud||!roles||typeof secret!=='string'||secret.length<32||!env.RADAR_RATE_LIMIT?.limit)return {error:denied(503)};
  const access=ctx?.access;
  // The trusted execution context exists only for a directly Access-authenticated request.
  if(!access||access.aud!==aud||typeof access.getIdentity!=='function')return {error:denied()};
  let identity;
  try {identity=await access.getIdentity();} catch {return {error:denied(503)};}
  if(typeof identity?.email!=='string'||identity.email.length>254)return {error:denied()};
  const email=identity.email.toLowerCase();
  const role=roles.get(email);
  if(!role)return {error:denied(403)};
  const method=request.method;
  // Cookie-based browser authentication requires same-origin checks for mutations.
  if(!['GET','HEAD'].includes(method)&&request.headers.get('Origin')!==new URL(request.url).origin)return {error:denied(403)};
  const site=request.headers.get('Sec-Fetch-Site');
  if(!['GET','HEAD'].includes(method)&&site==='cross-site')return {error:denied(403)};
  const read=method==='GET'&&READ.has(path);
  const preview=role==='operador'&&method==='POST'&&path==='/api/selecao/preview';
  if(!(painel&&['GET','HEAD'].includes(method))&&role!=='admin'&&!read&&!preview)return {error:denied(403)};
  try {
    const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const digest=await crypto.subtle.sign('HMAC',key,encoder.encode('access:'+aud+':'+email));
    const id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(!(await env.RADAR_RATE_LIMIT.limit({key:id})).success)return {error:denied(429)};
  } catch {return {error:denied(503)};}
  return {role};
}
