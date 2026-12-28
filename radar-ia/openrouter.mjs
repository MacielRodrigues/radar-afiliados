import {falhaHTTP,classificarExcecao,proximaPermitida,reservarDiagnostico,guardarEspera} from './diagnostico-provedor.mjs';
// Diagnóstico real manual, desativado por padrão. Sem prompt ou modelo do operador.
export const MODELO='google/gemma-4-26b-a4b-it:free';
const URL_API='https://openrouter.ai/api/v1/chat/completions';
const TOKEN_RESPOSTA='RADAR_OK';
const cfg=env=>env.PUBLICAR==='false' && env.RADAR_IA_OPENROUTER_TESTE==='true';
const chave=env=>typeof env.RADAR_OPENROUTER_API_KEY==='string' && /^sk-or-v1-[A-Za-z0-9_-]{16,256}$/.test(env.RADAR_OPENROUTER_API_KEY);
export function origemPermitida(env,origem){
  try{
    const u=new URL(env.RADAR_IA_PREVIEW_ORIGIN);
    return cfg(env)&&u.protocol==='https:'&&u.origin===env.RADAR_IA_PREVIEW_ORIGIN&&u.origin===origem&&u.hostname!=='radar-afiliados.rmaciel277.workers.dev'&&u.hostname.endsWith('.rmaciel277.workers.dev');
  }catch{return false;}
}
const resultado=(estado,extra={})=>({provedor:'openrouter',modelo:MODELO,estado,...extra});
const resposta=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
async function jsonLimitado(res,max=65536){
 const leitor=res.body?.getReader();if(!leitor)throw Error();
 const decoder=new TextDecoder('utf-8',{fatal:true});let texto='',total=0;
 try{while(true){const {done,value}=await leitor.read();if(done)break;total+=value.byteLength;if(total>max){await leitor.cancel();throw Error();}texto+=decoder.decode(value,{stream:true});}return JSON.parse(texto+decoder.decode());}
 finally{leitor.releaseLock();}
}
export async function diagnostico(env,transport=fetch){
 if(!cfg(env))return resultado('desativado');
 if(!chave(env))return resultado('credencial_pendente');
 try{
  const res=await transport(URL_API,{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+env.RADAR_OPENROUTER_API_KEY},
   body:JSON.stringify({model:MODELO,messages:[{role:'user',content:'Responda somente RADAR_OK, sem explicações.'}],max_tokens:64,stream:false,plugins:[],provider:{allow_fallbacks:false,data_collection:'deny',max_price:{prompt:0,completion:0,request:0}}})
  });
  if(!res.ok){const r=await falhaHTTP(res);return resultado(r.estado,r.aguardarAte?{aguardarAte:r.aguardarAte}:{});}
  const data=await jsonLimitado(res);
  if(data?.usage?.cost!==0)return resultado('custo_nao_confirmado');
  const model=data?.model;
  if(model!==MODELO&&model!==MODELO.replace(':free',''))return resultado('modelo_nao_confirmado');
  if(data?.choices?.length!==1||data.choices[0]?.message?.content?.trim()!==TOKEN_RESPOSTA)return resultado('resposta_invalida');
  return resultado('aprovado',{custoUSD:0});
 }catch(e){return resultado(classificarExcecao(e,'falha_ou_timeout'));}
}
// O Durable Object existente mantém a reserva atômica antes de chamar a rede.
// Reserva por 24h mesmo em falha, interrupção ou timeout.
export class TesteOpenRouter{
 constructor(sql,env){this.sql=sql;this.env=env;}
 iniciar(){this.sql.exec('CREATE TABLE IF NOT EXISTS radar_ia_teste_openrouter (id INTEGER PRIMARY KEY CHECK(id=1), horario INTEGER NOT NULL, estado TEXT NOT NULL)');}
 status(){
  if(!cfg(this.env))return resposta(resultado('desativado'));
  if(!chave(this.env))return resposta(resultado('credencial_pendente'));
  this.iniciar();const row=this.sql.exec('SELECT horario,estado FROM radar_ia_teste_openrouter WHERE id=1').toArray()[0];
  return resposta(resultado(row?.estado??'pronto_para_teste',{ultimaTentativa:row?new Date(row.horario).toISOString():null,proximaPermitida:row?new Date(proximaPermitida(this.sql,'openrouter',row.horario)).toISOString():null}));
 }
 async executar(agora=Date.now(),transport=fetch){
  if(!cfg(this.env))return resposta(resultado('desativado'),403);
  if(!chave(this.env))return resposta(resultado('credencial_pendente'),409);
  this.iniciar();
  if(!reservarDiagnostico(this.sql,'radar_ia_teste_openrouter','openrouter',agora))return resposta(resultado('intervalo_minimo'),429);
  const r=await diagnostico(this.env,transport);
  guardarEspera(this.sql,'openrouter',r,agora);
  this.sql.exec('UPDATE radar_ia_teste_openrouter SET estado=? WHERE id=1 AND horario=?',r.estado,agora);
  return resposta({...r,proximaPermitida:new Date(proximaPermitida(this.sql,'openrouter',agora)).toISOString()});
 }
}
