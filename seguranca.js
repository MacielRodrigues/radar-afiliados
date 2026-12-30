// Controles comuns de fronteira. Nenhuma credencial é persistida ou registrada.
const encoder = new TextEncoder();
const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
export async function conferirAdmin(request, chave) {
  if (typeof chave !== 'string' || !chave || chave.length > 4096) return false;
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || auth.length > 4103) return false;
  const [esperado, recebido] = await Promise.all([digest(chave), digest(auth.slice(7))]);
  if (typeof crypto.subtle.timingSafeEqual === 'function')
    return crypto.subtle.timingSafeEqual(esperado, recebido);
  // Compatibilidade com execução de testes fora do Workers.
  const a = new Uint8Array(esperado), b = new Uint8Array(recebido);
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i] ^ b[i];
  return diferenca === 0;
}
export async function protegerAdmin(request, env, chave) {
  const autorizado = await conferirAdmin(request, chave);
  if (!chave) return new Response('Acesso negado.', {status:401});
  // A chave do contador é pseudonimizada; não persistir IP nem credenciais na fila.
  if (!env.RADAR_RATE_LIMIT || typeof env.RADAR_RATE_LIMIT.limit !== 'function')
    return new Response(autorizado ? 'Proteção temporariamente indisponível.' : 'Acesso negado.', {status:autorizado ? 503 : 401});
  try {
    const ip = (request.headers.get('CF-Connecting-IP') || 'sem-ip').slice(0,128);
    const key = await crypto.subtle.importKey('raw',encoder.encode(chave),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const hash = await crypto.subtle.sign('HMAC',key,encoder.encode((autorizado?'admin:':'tentativa:')+ip));
    const id = Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const limite = await env.RADAR_RATE_LIMIT.limit({key:id});
    if (!limite.success) return new Response('Limite temporário. Tente novamente.',{status:429,headers:{'Retry-After':'60'}});
  } catch { return new Response(autorizado ? 'Proteção temporariamente indisponível.' : 'Acesso negado.',{status:autorizado?503:401}); }
  return autorizado ? null : new Response('Acesso negado.',{status:401});
}

export class EntradaInvalida extends Error {
  constructor(status=400){super('Entrada inválida');this.status=status;}
}
export async function lerJsonLimitado(request, limite) {
  const declarado=request.headers.get('Content-Length');
  if (declarado!==null && Number(declarado)>limite) throw new EntradaInvalida(413);
  const leitor=request.body?.getReader();
  if (!leitor) throw new EntradaInvalida();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let texto='',bytes=0;
  try {
    while (true) {
      const {done,value}=await leitor.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>limite){await leitor.cancel();throw new EntradaInvalida(413);}
      texto+=decoder.decode(value,{stream:true});
    }
    texto+=decoder.decode();
    const objeto=JSON.parse(texto);
    if(!objeto || typeof objeto!=='object' || Array.isArray(objeto))throw new EntradaInvalida();
    return objeto;
  } catch(e) { if(e instanceof EntradaInvalida)throw e;throw new EntradaInvalida(); }
  finally { leitor.releaseLock(); }
}
export function respostaEntrada(e) {
  return new Response(e instanceof EntradaInvalida && e.status===413?'Entrada grande demais.':'Entrada inválida.',{status:e instanceof EntradaInvalida ? e.status : 400});
}
const CURTOS=new Set(['meli.la','s.shopee.com.br','shope.ee']);
const ML=new Set(['mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br']);
export function linkOfertaPermitido(valor, somenteML=false) {
  if(typeof valor!=='string'||valor.length>1500||valor!==valor.trim())return null;
  try{
    const u=new URL(valor);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.href.length>1500)return null;
    // Links curtos oficiais sem parâmetros adicionais; páginas ML somente de produto.
    if(CURTOS.has(u.hostname)&&(!somenteML||u.hostname==='meli.la')&&/^\/[A-Za-z0-9_-]{2,200}\/?$/.test(u.pathname))return u.href;
    if(ML.has(u.hostname)&&(/^\/MLB-\d{4,}(?:-[A-Za-z0-9_-]+)?\/?$/.test(u.pathname)||/^\/(?:[A-Za-z0-9_-]+\/)?p\/MLB\d{4,}\/?$/.test(u.pathname)))return u.href;
  }catch{}
  return null;
}
export function reforcarResposta(response,path) {
  const h=new Headers(response.headers);
  h.set('X-Content-Type-Options','nosniff');
  h.set('Referrer-Policy','no-referrer');
  h.set('X-Frame-Options','DENY');
  if(path.startsWith('/api/')||['/','/index.html','/divulgacao','/divulgacao.html','/divulgacao/'].includes(path))h.set('Cache-Control','no-store, max-age=0');
  if(!h.has('Content-Security-Policy')){
    // Painéis legados usam scripts/estilos inline; isolar scripts externos e frames.
    const painel=['/','/index.html','/divulgacao','/divulgacao.html','/divulgacao/'].includes(path);
    h.set('Content-Security-Policy',path==='/privacidade.html'?"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'":painel?"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; " + (['/','/index.html'].includes(path)?"img-src 'self' https://http2.mlstatic.com; ":"") + (['/divulgacao','/divulgacao.html','/divulgacao/'].includes(path)?"media-src blob:; img-src 'self' https://http2.mlstatic.com; ":"") + "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
}

