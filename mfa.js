// TOTP (RFC 6238, SHA-1, 6 digits/30s) + short signed session.
// Secrets are provided only by the Worker environment. No code or session is stored.
const enc=new TextEncoder(), STEP=30, SESSION=600, B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const equal=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
export function mfaAtiva(env){return env.RADAR_MFA_REQUIRED==='true'||env.RADAR_MFA_SECRET!==undefined;}
function segredo(env){
  const s=env.RADAR_MFA_SECRET;
  if(typeof s!=='string'||!/^[A-Z2-7]{32}$/.test(s))return null;
  let acc=0,bits=0;const out=[];
  for(const c of s){acc=(acc<<5)|B32.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((acc>>>bits)&255);}}
  return new Uint8Array(out);
}
async function hmac(key,alg,data){
 const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:alg},false,['sign']);
 return crypto.subtle.sign('HMAC',k,data);
}
async function totp(key,counter){
 const message=new ArrayBuffer(8);new DataView(message).setBigUint64(0,BigInt(counter));
 const h=new Uint8Array(await hmac(key,'SHA-1',message)),o=h[h.length-1]&15;
 const n=(((h[o]&127)<<24)|(h[o+1]<<16)|(h[o+2]<<8)|h[o+3])%1000000;
 return String(n).padStart(6,'0');
}
const negado=()=>new Response('Autenticação em duas etapas necessária. Informe um código válido do autenticador.',{status:401,headers:{'X-Radar-MFA':'required'}});
const indisponivel=()=>new Response('Autenticação em duas etapas indisponível.',{status:503});
async function assinatura(key,admin,payload){
 return hex(await hmac(key,'SHA-256',enc.encode(JSON.stringify(['radar-mfa-v1',admin,payload]))));
}
export async function conferirSessao(request,env,admin,now=Date.now()){
 if(!mfaAtiva(env))return null;
 const key=segredo(env);if(!key)return indisponivel();
 const token=request.headers.get('X-Radar-Session')||'';
 if(!/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(token))return negado();
 const [exp,nonce,sig]=token.split('.'),seconds=Math.floor(now/1000),expires=Number(exp);
 if(expires<=seconds||expires>seconds+SESSION)return negado();
 return equal(sig,await assinatura(key,admin,exp+'.'+nonce))?null:negado();
}
export async function emitirSessao(request,env,admin,reservar,now=Date.now()){
 if(!mfaAtiva(env))return Response.json({mfa:false});
 const key=segredo(env);if(!key)return indisponivel();
 // The existing per-IP limit also applies. This shared key limits attempts across IPs
 // within the platform's rate-limit scope, before evaluating the code.
 try{if(!(await env.RADAR_RATE_LIMIT.limit({key:'radar-mfa-attempt'})).success)
   return new Response('Limite temporário.',{status:429,headers:{'Retry-After':'60'}});}
 catch{return indisponivel();}
 const code=request.headers.get('X-Radar-Code')||'';
 if(!/^\d{6}$/.test(code))return negado();
 const counter=Math.floor(now/1000/STEP);
 let valid=null;
 for(const candidate of [counter-1,counter,counter+1]){
  if(equal(code,await totp(key,candidate)))valid=candidate;
 }
 if(valid===null)return negado();
 // Atomic persistent reservation prevents a code from authorizing another session.
 const reserved=await reservar(valid);
 if(reserved===null)return indisponivel();
 if(!reserved)return negado();
 const payload=String(Math.floor(now/1000)+SESSION)+'.'+hex(crypto.getRandomValues(new Uint8Array(16)));
 return Response.json({mfa:true,sessao:payload+'.'+await assinatura(key,admin,payload),expiraEm:SESSION});
}
