// Diagnóstico isolado: uma chamada manual, sem gateway, sem API key e sem fallback pago.
export const MODELO_CF='@cf/google/gemma-4-26b-a4b-it';
const INTERVALO=86400000;
const PREVIEW='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const resultado=(estado,extra={})=>({provedor:'cloudflare',modelo:MODELO_CF,estado,...extra});
const resposta=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
const cfg=env=>env.PUBLICAR==='false'&&env.RADAR_IA_CLOUDFLARE_TESTE==='true'&&env.RADAR_IA_PREVIEW_ORIGIN===PREVIEW;
const plano=env=>env.RADAR_IA_CF_PLANO_FREE==='true'&&Date.parse(env.RADAR_IA_CF_FREE_ATE)>Date.now();
const vinculada=env=>typeof env.RADAR_AI?.run==='function';
export const origemCloudflare=(env,origem)=>cfg(env)&&origem===PREVIEW;
export async function diagnosticoCF(env){
 if(!cfg(env))return resultado('desativado');
 if(!plano(env))return resultado('plano_nao_confirmado');
 if(!vinculada(env))return resultado('binding_pendente');
 try{
  const d=await env.RADAR_AI.run(MODELO_CF,{messages:[{role:'user',content:'Responda somente RADAR_OK, sem explicações.'}],max_completion_tokens:64,temperature:0,stream:false,chat_template_kwargs:{enable_thinking:false}});
  const c=d?.choices;
  const texto=Array.isArray(c)&&c.length===1&&!c[0]?.message?.tool_calls?.length?c[0]?.message?.content:d?.response;
  if(typeof texto!=='string'||texto.trim()!=='RADAR_OK')return resultado('resposta_invalida');
  return resultado('aprovado',{plano:'Workers Free'});
 }catch(e){
  const s=String(e?.message??'');
  return resultado(/\b(429|3036)\b/.test(s)?'limite_provedor':/\b(403|5035|402)\b/.test(s)?'acesso_negado':'falha_ou_timeout');
 }
}
export class TesteCloudflareAI{
 constructor(sql,env){this.sql=sql;this.env=env;}
 iniciar(){this.sql.exec('CREATE TABLE IF NOT EXISTS radar_ia_teste_cloudflare (id INTEGER PRIMARY KEY CHECK(id=1), horario INTEGER NOT NULL, estado TEXT NOT NULL)');}
 status(){
  if(!cfg(this.env))return resposta(resultado('desativado'));
  if(!plano(this.env))return resposta(resultado('plano_nao_confirmado'));
  if(!vinculada(this.env))return resposta(resultado('binding_pendente'));
  this.iniciar();const row=this.sql.exec('SELECT horario,estado FROM radar_ia_teste_cloudflare WHERE id=1').toArray()[0];
  return resposta(resultado(row?.estado??'pronto_para_teste',{ultimaTentativa:row?new Date(row.horario).toISOString():null,proximaPermitida:row?new Date(row.horario+INTERVALO).toISOString():null}));
 }
 async executar(agora=Date.now()){
  if(!cfg(this.env))return resposta(resultado('desativado'),403);
  if(!plano(this.env))return resposta(resultado('plano_nao_confirmado'),403);
  if(!vinculada(this.env))return resposta(resultado('binding_pendente'),409);
  this.iniciar();
  const reserva=this.sql.exec("INSERT INTO radar_ia_teste_cloudflare VALUES(1,?,'iniciado') ON CONFLICT(id) DO UPDATE SET horario=excluded.horario,estado='iniciado' WHERE radar_ia_teste_cloudflare.horario<=? RETURNING horario",agora,agora-INTERVALO).toArray();
  if(!reserva.length)return resposta(resultado('intervalo_minimo'),429);
  const r=await diagnosticoCF(this.env);
  this.sql.exec('UPDATE radar_ia_teste_cloudflare SET estado=? WHERE id=1 AND horario=?',r.estado,agora);
  return resposta(r);
 }
}
