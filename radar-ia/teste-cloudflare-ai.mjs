import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from '../worker.js';
import {diagnosticoCF,TesteCloudflareAI,MODELO_CF,origemCloudflare} from './cloudflare-ai.mjs';
const origem='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const ok=async()=>({choices:[{message:{content:'RADAR_OK'}}]});
const env=run=>({RADAR_ADMIN:'teste',PUBLICAR:'false',RADAR_IA_PREVIEW_ORIGIN:origem,RADAR_IA_CLOUDFLARE_TESTE:'true',RADAR_IA_CF_PLANO_FREE:'true',RADAR_IA_CF_FREE_ATE:new Date(Date.now()+60000).toISOString(),RADAR_AI:{run:run??ok},RADAR_RATE_LIMIT:{limit:async()=>({success:true})}});
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows};}};};
test('only fixed native model, short static prompt, no gateway, no tools',async()=>{
 let calls=0;const e=env(async(...a)=>{calls++;assert.equal(a.length,2);assert.equal(a[0],MODELO_CF);assert.equal(a[1].max_completion_tokens,64);assert.equal(a[1].stream,false);assert.equal(a[1].tools,undefined);assert.equal(a[1].messages.length,1);return ok();});
 assert.equal((await diagnosticoCF(e)).estado,'aprovado');assert.equal(calls,1);
});
test('guards: publication, flag, origin, expired plan, missing binding',async()=>{
 let calls=0;for(const [k,v,state] of [['PUBLICAR','true','desativado'],['RADAR_IA_CLOUDFLARE_TESTE','false','desativado'],['RADAR_IA_PREVIEW_ORIGIN','https://example.com','desativado'],['RADAR_IA_CF_PLANO_FREE','false','plano_nao_confirmado'],['RADAR_IA_CF_FREE_ATE','2020-01-01','plano_nao_confirmado'],['RADAR_AI',undefined,'binding_pendente']]){
 const e=env(()=>{calls++;return ok();});e[k]=v;assert.equal((await diagnosticoCF(e)).estado,state);}assert.equal(calls,0);
});
test('provider limit, refusal and invalid result are not retried or exposed',async()=>{
 for(const [msg,state] of [['429 secret','limite_provedor'],['403 secret','acesso_negado'],['secret','falha_ou_timeout']]){
 let calls=0;const result=await diagnosticoCF(env(async()=>{calls++;throw Error(msg);}));
 assert.equal(result.estado,state);assert.equal(calls,1);assert(!JSON.stringify(result).includes('secret'));
 }assert.equal((await diagnosticoCF(env(async()=>({response:'wrong'})))).estado,'resposta_invalida');
});
test('concurrent and failed attempts reserve persistent 24h interval',async()=>{
 let n=0,release;const pause=new Promise(r=>release=r);const db=sql(),e=env(async()=>{n++;await pause;throw Error('429');});
 const a=new TesteCloudflareAI(db,e),p=a.executar(100000);assert.equal((await a.executar(100001)).status,429);release();await p;
 const b=new TesteCloudflareAI(db,e);assert.equal((await b.status().json()).estado,'limite_provedor');assert.equal((await b.executar(100002)).status,429);assert.equal(n,1);
});
test('admin and explicit confirmation are required; production never calls AI',async()=>{
 let n=0;const e=env(async()=>{n++;return ok();}),db=sql(),f=new Fila({storage:{sql:db}},e);e.FILA={idFromName:x=>x,get:()=>f};
 const req=(method,key,body,base=origem)=>worker.fetch(new Request(base+'/api/ia/cloudflare/teste',{method,headers:{Authorization:'Bearer '+key},body:body===undefined?undefined:JSON.stringify(body)}),e);
 assert(origemCloudflare(e,origem));assert(!origemCloudflare(e,'https://radar-afiliados.rmaciel277.workers.dev'));
 assert.equal((await req('GET','errada')).status,401);assert.equal((await req('GET','teste',undefined,'https://radar-afiliados.rmaciel277.workers.dev')).status,403);
 assert.equal((await req('POST','teste',{confirmar:true,prompt:'x'})).status,400);
 assert.equal((await req('POST','teste',{confirmar:false})).status,400);
 assert.equal((await (await req('GET','teste')).json()).estado,'pronto_para_teste');assert.equal(n,0);
 assert.equal((await (await req('POST','teste',{confirmar:true})).json()).estado,'aprovado');assert.equal((await req('POST','teste',{confirmar:true})).status,429);assert.equal(n,1);assert.equal(db.exec('SELECT count(*) AS n FROM ofertas').toArray()[0].n,0);
});
