import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {statusGemini,chamadaGemini,MODELO_GEMINI} from './gemini.mjs';
import {CampanhaAI} from './campanha-ai.mjs';
const origem='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const agora=Date.now(),escolha='{"id":"DEMO_A","angulo":"economia"}';
const env=()=>({PUBLICAR:'false',RADAR_IA_PREVIEW_ORIGIN:origem,RADAR_IA_CAMPANHA_TESTE:'true',RADAR_IA_GEMINI_TESTE:'true',RADAR_IA_GEMINI_PLANO_FREE:'true',RADAR_IA_GEMINI_FREE_ATE:new Date(Date.now()+60000).toISOString(),RADAR_GEMINI_API_KEY:'AQ.TESTEtesttesttesttesttesttesttesttesttest'});
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows};}};};
const ok=()=>Response.json({modelVersion:MODELO_GEMINI,candidates:[{finishReason:'STOP',content:{parts:[{text:escolha}]}}]});
test('Gemini blocked without preview, key, verified current Free project and explicit activation',async()=>{
 let n=0;
 for(const [k,v,estado] of [['PUBLICAR','true','desativado'],['RADAR_IA_PREVIEW_ORIGIN','https://outro.com','desativado'],['RADAR_IA_GEMINI_TESTE','false','desativado'],['RADAR_IA_GEMINI_PLANO_FREE','false','plano_nao_confirmado'],['RADAR_IA_GEMINI_FREE_ATE','2020-01-01','plano_nao_confirmado'],['RADAR_GEMINI_API_KEY','fake','credencial_pendente']]){
 const e=env();e[k]=v;assert.equal(statusGemini(e),estado);assert.equal((await chamadaGemini(e,'teste',()=>{n++;throw Error();})).estado,estado);
 }assert.equal(n,0);
});
test('fixed Gemini model, JSON schema, short response, credential in header not URL, no tools',async()=>{
 let n=0;const r=await chamadaGemini(env(),'teste',async(url,o)=>{n++;assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/'+MODELO_GEMINI+':generateContent');assert.equal(o.redirect,'error');const b=JSON.parse(o.body);assert.equal(b.generationConfig.maxOutputTokens,512);assert.equal(b.generationConfig.responseMimeType,'application/json');assert.deepEqual(b.generationConfig.responseSchema.required,['id','angulo']);assert.equal(b.tools,undefined);assert.equal(b.contents.length,1);assert.equal(typeof o.headers['x-goog-api-key'],'string');return ok();});
 assert.equal(r.estado,'ok');assert.equal(r.texto,escolha);assert.equal(n,1);
});
test('provider errors, invalid model and truncated output stop without retry or leaking details',async()=>{
 for(const [codigo,estado] of [[429,'limite_provedor'],[402,'bloqueio_financeiro'],[403,'acesso_negado'],[500,'falha_provedor']]){
 let n=0;const r=await chamadaGemini(env(),'teste',async()=>{n++;return new Response('secret',{status:codigo});});assert.equal(r.estado,estado);assert.equal(n,1);assert(!JSON.stringify(r).includes('secret'));}
 assert.equal((await chamadaGemini(env(),'teste',async()=>Response.json({modelVersion:'outro'}))).estado,'modelo_nao_confirmado');
 assert.equal((await chamadaGemini(env(),'teste',async()=>Response.json({modelVersion:MODELO_GEMINI,candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:escolha}]}}]}))).estado,'resposta_invalida');
});
test('four-provider simulation: first three fail, fourth succeeds without consuming quotas',async()=>{
 const c=new CampanhaAI(sql(),env());let n=0;
 const d=await(await c.executar('simulado_gemini',agora,()=>{n++;throw Error();})).json();
 assert.equal(d.provedor,'gemini');assert.equal(d.modo,'simulado_gemini');assert.equal(d.publicar,false);assert.equal(d.anuncio.link,null);assert.deepEqual(d.tentativas.map(p=>p.estado),['limite_provedor','limite_provedor','limite_provedor','aprovado']);assert.equal(n,0);assert.equal(c.statusProvedor('gemini').ultimaTentativa,null);
});
test('real adapter path falls back to fourth provider and preserves 24h quota',async()=>{
 let n=0;const db=sql(),e=env(),c=new CampanhaAI(db,e);
 const adapter=async()=>{n++;return ok();};
 const d=await(await c.executar('real',agora,adapter)).json();assert.equal(d.provedor,'gemini');assert.equal(n,1);
 const r=await(await new CampanhaAI(db,e).executar('real',agora+1,adapter)).json();assert.equal(r.estado,'indisponivel');assert.equal(n,1);assert.equal(r.tentativas[3].estado,'intervalo_minimo');
});
test('billing refusal stops the fallback chain before Gemini',async()=>{
 let n=0;const e=env();e.RADAR_IA_OPENROUTER_TESTE='true';e.RADAR_OPENROUTER_API_KEY='sk-or-v1-FAKEfakefakefake1234';
 const d=await(await new CampanhaAI(sql(),e).executar('real',agora,async()=>{n++;return new Response(null,{status:402});})).json();assert.equal(d.estado,'indisponivel');assert.equal(n,1);assert.equal(d.tentativas.length,2);
});

test('authorization key with dot is accepted, malformed keys remain blocked',()=>{
 const e=env();assert.equal(statusGemini(e),'disponivel');
 for(const key of ['AQ.bad','AQ.test.testtesttesttesttesttesttest','AQ.abc\nxxxxxxxxxxxxxxxxxxxxxxxxxxx']){
 e.RADAR_GEMINI_API_KEY=key;assert.equal(statusGemini(e),'credencial_pendente');}
});
