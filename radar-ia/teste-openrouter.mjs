import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from '../worker.js';
import {diagnostico,TesteOpenRouter,MODELO,origemPermitida} from './openrouter.mjs';
const origin='https://ia-preview.rmaciel277.workers.dev';
const env0=()=>({RADAR_ADMIN:'teste',PUBLICAR:'false',RADAR_IA_OPENROUTER_TESTE:'true',RADAR_IA_PREVIEW_ORIGIN:origin,RADAR_OPENROUTER_API_KEY:'sk-or-v1-FAKEfakefakefake1234',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}});
// Cloudflare's exec is eager, including statements with no result.
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows};}};};
const data=(over={})=>({model:MODELO,choices:[{message:{content:'RADAR_OK'}}],usage:{cost:0},...over});
const ok=async()=>Response.json(data());
test('fixed free model, zero max price and no tools or paid fallback',async()=>{
 const r=await diagnostico(env0(),async(url,opts)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');assert.equal(opts.redirect,'error');
  const b=JSON.parse(opts.body);assert.equal(b.model,MODELO);assert.equal(b.models,undefined);assert.equal(b.provider.allow_fallbacks,false);assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0});assert.deepEqual(b.plugins,[]);assert.equal(b.tools,undefined);assert.equal(b.messages.length,1);assert.equal(b.max_tokens,64);return Response.json(data());
 });assert.equal(r.estado,'aprovado');assert.equal(r.custoUSD,0);
});
test('disabled or missing credentials never call transport',async()=>{
 let n=0;const call=()=>{n++;throw Error();};let e=env0();e.PUBLICAR='true';assert.equal((await diagnostico(e,call)).estado,'desativado');e=env0();delete e.RADAR_OPENROUTER_API_KEY;assert.equal((await diagnostico(e,call)).estado,'credencial_pendente');assert.equal(n,0);
});
test('reject unknown or nonzero cost, other model and invalid response',async()=>{
 for(const [d,state] of [[data({usage:{}}),'custo_nao_confirmado'],[data({usage:{cost:.01}}),'custo_nao_confirmado'],[data({model:'outro'}),'modelo_nao_confirmado'],[data({choices:[{message:{content:'inventado'}}]}),'resposta_invalida']]){
  const r=await diagnostico(env0(),async()=>Response.json(d));assert.equal(r.estado,state);
 }
});
test('provider errors have no retry, no error body or secret leakage',async()=>{
 for(const [status,expected] of [[429,'limite_provedor'],[402,'bloqueio_financeiro'],[403,'acesso_negado'],[500,'falha_provedor']]){
 let calls=0;const a=await diagnostico(env0(),async()=>{calls++;return new Response('secret response',{status});});assert.equal(calls,1);assert.equal(a.estado,expected);assert(!JSON.stringify(a).includes('secret'));
 }
});
test('invalid JSON and network errors are fail closed',async()=>{assert.equal((await diagnostico(env0(),async()=>new Response('bad'))).estado,'falha_ou_timeout');assert.equal((await diagnostico(env0(),async()=>{throw Error('secret');})).estado,'falha_ou_timeout');});
test('persistent reservation limits concurrent requests and retains failed attempt',async()=>{
 const db=sql(),e=env0(),a=new TesteOpenRouter(db,e);let calls=0,release;
 const pause=new Promise(r=>release=r);
 const p=a.executar(100000,async()=>{calls++;await pause;return new Response(null,{status:429});});
 assert.equal((await a.executar(100001,ok)).status,429);release();await p;
 const b=new TesteOpenRouter(db,e);assert.equal((await b.executar(100002,ok)).status,429);assert.equal(calls,1);assert.equal((await b.status().json()).estado,'limite_provedor');
 assert.equal((await b.executar(100000+86400000,ok)).status,200);
});
test('origin and production are blocked',()=>{
 const e=env0();assert(origemPermitida(e,origin));assert(!origemPermitida(e,'https://radar-afiliados.rmaciel277.workers.dev'));assert(!origemPermitida(e,'https://other.example'));e.PUBLICAR='true';assert(!origemPermitida(e,origin));e.PUBLICAR='false';e.RADAR_IA_PREVIEW_ORIGIN='https://radar-afiliados.rmaciel277.workers.dev';assert(!origemPermitida(e,e.RADAR_IA_PREVIEW_ORIGIN));
});
test('worker route requires admin, valid preview origin, explicit confirmation; never sends without them',async()=>{
 const e=env0(),db=sql(),f=new Fila({storage:{sql:db}},e);e.FILA={idFromName:x=>x,get:()=>f};
 let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;return Response.json(data());};
 const req=(method,key,body,base=origin)=>worker.fetch(new Request(base+'/api/ia/openrouter/teste',{method,headers:{Authorization:'Bearer '+key},body:body===undefined?undefined:JSON.stringify(body)}),e);
 try{
  assert.equal((await req('GET','errada')).status,401);
  assert.equal((await req('GET','teste',undefined,'https://radar-afiliados.rmaciel277.workers.dev')).status,403);
  assert.equal((await req('POST','teste',{confirmar:false})).status,400);
  assert.equal((await req('POST','teste',{confirmar:true,prompt:'x'})).status,400);
  assert.equal((await (await req('GET','teste')).json()).estado,'pronto_para_teste');
  assert.equal(calls,0);
  assert.equal((await (await req('POST','teste',{confirmar:true})).json()).estado,'aprovado');
  assert.equal((await req('POST','teste',{confirmar:true})).status,429);assert.equal(calls,1);
  assert.equal(db.exec('SELECT count(*) AS n FROM ofertas').toArray()[0].n,0);
 }finally{globalThis.fetch=old;}
});
