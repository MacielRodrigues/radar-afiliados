import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {statusGroq,chamadaGroq,MODELO_GROQ} from './groq.mjs';
import {CampanhaAI} from './campanha-ai.mjs';
const origem='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const agora=Date.now(),escolha='{"id":"DEMO_A","angulo":"economia"}';
const env=()=>({PUBLICAR:'false',RADAR_IA_PREVIEW_ORIGIN:origem,RADAR_IA_CAMPANHA_TESTE:'true',RADAR_IA_GROQ_TESTE:'true',RADAR_IA_GROQ_PLANO_FREE:'true',RADAR_IA_GROQ_FREE_ATE:new Date(Date.now()+60000).toISOString(),RADAR_GROQ_API_KEY:'gsk_TESTEfakefakefakefakefakefake'});
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows};}};};
const ok=()=>Response.json({model:MODELO_GROQ,choices:[{message:{content:escolha}}]});
test('Groq requires preview, explicit activation, confirmed current Free plan, key',async()=>{
 let n=0;
 for(const [k,v,estado] of [['PUBLICAR','true','desativado'],['RADAR_IA_PREVIEW_ORIGIN','https://outro.com','desativado'],['RADAR_IA_GROQ_TESTE','false','desativado'],['RADAR_IA_GROQ_PLANO_FREE','false','plano_nao_confirmado'],['RADAR_IA_GROQ_FREE_ATE','2020-01-01','plano_nao_confirmado'],['RADAR_GROQ_API_KEY','fake','credencial_pendente']]){
 const e=env();e[k]=v;assert.equal(statusGroq(e),estado);assert.equal((await chamadaGroq(e,'teste',()=>{n++;throw Error();})).estado,estado);
 }assert.equal(n,0);
});
test('Groq fixed model, bounded output, no tool access, no extras',async()=>{
 let n=0;const r=await chamadaGroq(env(),'teste',async(url,o)=>{n++;assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');assert.equal(o.redirect,'error');const b=JSON.parse(o.body);assert.equal(b.model,MODELO_GROQ);assert.equal(b.max_completion_tokens,512);assert.equal(b.reasoning_effort,'low');assert.equal(b.tools,undefined);assert.equal(b.stream,false);return ok();});
 assert.equal(r.estado,'ok');assert.equal(r.texto,escolha);assert.equal(n,1);
});
test('provider failure and billing block do not retry or reveal data',async()=>{
 for(const [codigo,estado] of [[429,'limite_provedor'],[402,'bloqueio_financeiro'],[403,'acesso_negado'],[500,'falha_provedor']]){
 let n=0;const r=await chamadaGroq(env(),'teste',async()=>{n++;return new Response('secret',{status:codigo});});assert.equal(r.estado,estado);assert.equal(n,1);assert(!JSON.stringify(r).includes('secret'));}
 assert.equal((await chamadaGroq(env(),'teste',async()=>Response.json({model:'outro'}))).estado,'modelo_nao_confirmado');
});
test('three-provider simulation succeeds after both other providers fail; no quota consumption',async()=>{
 const c=new CampanhaAI(sql(),env());let n=0;
 const d=await(await c.executar('simulado_groq',agora,()=>{n++;throw Error();})).json();
 assert.equal(d.provedor,'groq');assert.equal(d.modo,'simulado_groq');assert.equal(d.publicar,false);assert.equal(d.anuncio.link,null);assert.deepEqual(d.tentativas.map(p=>p.estado),['limite_provedor','limite_provedor','aprovado']);assert.equal(n,0);assert.equal(c.statusProvedor('groq').ultimaTentativa,null);
});
test('actual adapter path uses Groq after both others unavailable, one persistent call per 24h',async()=>{
 let n=0;const db=sql(),e=env(),c=new CampanhaAI(db,e);
 const adapter=async()=>{n++;return ok();};
 const d=await(await c.executar('real',agora,adapter)).json();assert.equal(d.provedor,'groq');assert.equal(n,1);
 const r=await(await new CampanhaAI(db,e).executar('real',agora+1,adapter)).json();assert.equal(r.estado,'indisponivel');assert.equal(n,1);assert.equal(r.tentativas[2].estado,'intervalo_minimo');
});
test('if previous provider reports billing block, Groq stays uncalled',async()=>{
 let n=0;const e=env();e.RADAR_IA_OPENROUTER_TESTE='true';e.RADAR_OPENROUTER_API_KEY='sk-or-v1-FAKEfakefakefake1234';
 const d=await(await new CampanhaAI(sql(),e).executar('real',agora,async()=>{n++;return new Response(null,{status:402});})).json();assert.equal(d.estado,'indisponivel');assert.equal(n,1);assert.equal(d.tentativas.length,2);
});
