import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from '../worker.js';
import {CampanhaAI,amostra,validarEscolha,orquestrar,origemCampanha} from './campanha-ai.mjs';
import {TesteCloudflareAI} from './cloudflare-ai.mjs';
import {TesteOpenRouter,MODELO} from './openrouter.mjs';
const origin='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const agora=Date.now();
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows};}};};
const escolha=JSON.stringify({id:'DEMO_A',angulo:'economia'});
const env=(run=async()=>({choices:[{message:{content:escolha}}]}))=>({RADAR_ADMIN:'teste',PUBLICAR:'false',RADAR_IA_PREVIEW_ORIGIN:origin,RADAR_IA_CAMPANHA_TESTE:'true',RADAR_IA_CLOUDFLARE_TESTE:'true',RADAR_IA_CF_PLANO_FREE:'true',RADAR_IA_CF_FREE_ATE:new Date(Date.now()+60000).toISOString(),RADAR_AI:{run},RADAR_IA_OPENROUTER_TESTE:'true',RADAR_OPENROUTER_API_KEY:'sk-or-v1-FAKEfakefakefake1234',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}});
const mockOR=async()=>Response.json({model:MODELO,usage:{cost:0},choices:[{message:{content:escolha}}]});
test('selector filters fictitious low metrics and unavailable product; strict output',()=>{
 const a=amostra(agora);assert.equal(a.recebidos,4);assert.equal(a.candidatos.length,2);assert.equal(a.candidatos[0].id,'DEMO_A');
 assert.equal(a.rejeitados.criterios_minimos,1);assert.equal(a.rejeitados.indisponivel,1);
 for(const v of ['bad',JSON.stringify({id:'DEMO_C',angulo:'economia'}),JSON.stringify({id:'DEMO_A',angulo:'unknown'}),JSON.stringify({id:'DEMO_A',angulo:'economia',link:'x'})])assert.equal(validarEscolha(v,a.candidatos),null);
 assert.equal(validarEscolha(escolha,a.candidatos).produto.id,'DEMO_A');
});
test('simulation exercises fallback and does not reserve or call external providers',async()=>{
 let n=0;const e=env(()=>{n++;throw Error();});const c=new CampanhaAI(sql(),e);
 const d=await (await c.executar('simulado',agora,()=>{n++;throw Error();})).json();
 assert.equal(d.estado,'aprovado');assert.equal(d.modo,'simulado');assert.equal(d.provedor,'openrouter');assert.deepEqual(d.tentativas,[{provedor:'cloudflare',estado:'limite_provedor'},{provedor:'openrouter',estado:'aprovado'}]);
 assert.equal(d.anuncio.publicar,false);assert.equal(d.anuncio.link,null);assert.match(d.anuncio.rotulo,/FICTÍCIO/);assert.match(d.anuncio.legenda,/79,90/);assert.equal(n,0);
 assert.equal(c.statusProvedor('cloudflare').ultimaTentativa,null);assert.equal(c.statusProvedor('openrouter').ultimaTentativa,null);
});
test('real primary succeeds without calling backup; shared reservation blocks repeat',async()=>{
 let cf=0,or=0;const e=env(async(model,p)=>{cf++;assert.equal(model,'@cf/google/gemma-4-26b-a4b-it');assert.equal(p.max_completion_tokens,128);assert.match(p.messages[0].content,/FICTÍCIOS/);return {choices:[{message:{content:escolha}}]};});
 const db=sql(),c=new CampanhaAI(db,e);
 const d=await (await c.executar('real',agora,async()=>{or++;return mockOR();})).json();assert.equal(d.provedor,'cloudflare');assert.equal(cf,1);assert.equal(or,0);
 assert.equal((await new TesteCloudflareAI(db,e).executar(agora+1)).status,429);
});
test('real fallback if Cloudflare returns invalid response; OpenRouter fixed free route and budget',async()=>{
 let cf=0,or=0;const e=env(async()=>{cf++;return {choices:[{message:{content:'fake'}}]};}),c=new CampanhaAI(sql(),e);
 const r=await (await c.executar('real',agora,async(url,opt)=>{or++;assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');const b=JSON.parse(opt.body);assert.equal(b.model,MODELO);assert.equal(b.provider.allow_fallbacks,false);assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0});return mockOR();})).json();
 assert.equal(r.provedor,'openrouter');assert.equal(cf,1);assert.equal(or,1);assert.equal(r.tentativas[0].estado,'resposta_invalida');
});
test('previous diagnostic reservations block BOTH live providers, remain unchanged during simulation',async()=>{
 let n=0;const e=env(async()=>{n++;return {response:'RADAR_OK'};}),db=sql();
 await new TesteCloudflareAI(db,e).executar(agora);
 await new TesteOpenRouter(db,e).executar(agora,async()=>{n++;return new Response(null,{status:429});});
 const c=new CampanhaAI(db,e),antes=await c.status().json();
 await c.executar('simulado',agora+1);
 const r=await (await c.executar('real',agora+1,async()=>{n++;throw Error();})).json();
 assert.equal(r.estado,'indisponivel');assert.equal(n,2);assert.deepEqual(await c.status().json(),antes);assert.equal(r.anuncio,null);
 assert(r.tentativas.filter(t=>['cloudflare','openrouter'].includes(t.provedor)).every(t=>t.estado==='intervalo_minimo'));assert.equal(r.tentativas.find(t=>t.provedor==='groq').estado,'desativado');
});
test('expired free-plan confirmation and missing key block live network',async()=>{
 let n=0;const e=env(()=>{n++;throw Error();});e.RADAR_IA_CF_FREE_ATE='2020-01-01';delete e.RADAR_OPENROUTER_API_KEY;
 const d=await (await new CampanhaAI(sql(),e).executar('real',agora,()=>{n++;throw Error();})).json();assert.equal(d.estado,'indisponivel');assert.equal(n,0);
});
test('unknown or nonzero cost stops and never creates announcement',async()=>{
 const e=env(async()=>{throw Error('429');}),c=new CampanhaAI(sql(),e);
 const d=await (await c.executar('real',agora,async()=>Response.json({model:MODELO,usage:{cost:0.1},choices:[{message:{content:escolha}}]}))).json();
 assert.equal(d.estado,'indisponivel');assert.equal(d.anuncio,null);assert.equal(d.tentativas[1].estado,'custo_nao_confirmado');
});
test('concurrent campaigns share one reservation each, no duplicate provider calls',async()=>{
 let cf=0,or=0,release;const pause=new Promise(r=>release=r),e=env(async()=>{cf++;await pause;return {response:escolha};}),db=sql(),c=new CampanhaAI(db,e);
 const a=c.executar('real',agora,async()=>{or++;return mockOR();});
 const b=await c.executar('real',agora+1,async()=>{or++;return mockOR();});release();await a;
 assert.equal((await b.json()).provedor,'openrouter');assert.equal(cf,1);assert.equal(or,1);
});
test('web route requires authorization, exact preview, explicit test mode; no queue changes',async()=>{
 let calls=0;const e=env(()=>{calls++;throw Error();}),db=sql(),f=new Fila({storage:{sql:db}},e);e.FILA={idFromName:x=>x,get:()=>f};
 const req=(verb,key,body,base=origin)=>worker.fetch(new Request(base+'/api/ia/campanha/teste',{method:verb,headers:{Authorization:'Bearer '+key},body:body===undefined?undefined:JSON.stringify(body)}),e);
 assert(origemCampanha(e,origin));assert.equal((await req('GET','errada')).status,401);assert.equal((await req('GET','teste',undefined,'https://radar-afiliados.rmaciel277.workers.dev')).status,403);
 assert.equal((await req('POST','teste',{confirmar:true,modo:'simulado',prompt:'x'})).status,400);
 assert.equal((await req('POST','teste',{confirmar:false,modo:'simulado'})).status,400);
 assert.equal((await (await req('POST','teste',{confirmar:true,modo:'simulado'})).json()).estado,'aprovado');
 assert.equal(calls,0);assert.equal(db.exec('SELECT count(*) AS n FROM ofertas').toArray()[0].n,0);
});
