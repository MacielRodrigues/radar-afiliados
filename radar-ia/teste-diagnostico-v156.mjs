import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {classificarHTTP,classificarCloudflare,esperaHTTP,DIA} from './diagnostico-provedor.mjs';
import {chamadaGemini} from './gemini.mjs';
import {chamadaGroq} from './groq.mjs';
import {diagnostico,TesteOpenRouter,MODELO} from './openrouter.mjs';
import {TesteCloudflareAI,diagnosticoCF} from './cloudflare-ai.mjs';
import {CampanhaAI} from './campanha-ai.mjs';
const origem='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const env=()=>({PUBLICAR:'false',RADAR_IA_PREVIEW_ORIGIN:origem,RADAR_IA_CAMPANHA_TESTE:'true',RADAR_IA_GEMINI_TESTE:'true',RADAR_IA_GEMINI_PLANO_FREE:'true',RADAR_IA_GEMINI_FREE_ATE:new Date(Date.now()+7*DIA).toISOString(),RADAR_GEMINI_API_KEY:'AQ.'+'x'.repeat(40),RADAR_IA_GROQ_TESTE:'true',RADAR_IA_GROQ_PLANO_FREE:'true',RADAR_IA_GROQ_FREE_ATE:new Date(Date.now()+7*DIA).toISOString(),RADAR_GROQ_API_KEY:'gsk_'+'x'.repeat(40),RADAR_IA_OPENROUTER_TESTE:'true',RADAR_OPENROUTER_API_KEY:'sk-or-v1-'+'x'.repeat(40)});
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows};}};};
const erro=(code,header)=>new Response('dados privados que nunca devem sair',{status:code,headers:header?{'Retry-After':header}:{}});
test('classificação HTTP distingue limite, acesso, cobrança, solicitação, modelo e indisponibilidade',()=>{
 for(const [codigo,esperado] of [[503,'indisponibilidade_temporaria'],[429,'limite_provedor'],[400,'configuracao_invalida'],[404,'modelo_indisponivel'],[402,'bloqueio_financeiro'],[403,'acesso_negado'],[408,'tempo_esgotado']])assert.equal(classificarHTTP(codigo),esperado);
});
test('Gemini, Groq e OpenRouter classificam 503 sem retry nem vazamento',async()=>{
 for(const fn of [chamadaGemini,chamadaGroq, (e,p,t)=>diagnostico(e,t)]){
  let chamadas=0;const result=await fn(env(),'ficticio',async()=>{chamadas++;return erro(503,'60');});
  assert.equal(result.estado,'indisponibilidade_temporaria');assert.equal(chamadas,1);assert(result.aguardarAte>Date.now());assert(!JSON.stringify(result).includes('dados privados'));
 }
});
test('timeout explícito sem expor erro original',async()=>{
 for(const fn of [chamadaGemini,chamadaGroq,(e,p,t)=>diagnostico(e,t)]){
  const d=await fn(env(),'ficticio',async()=>{throw new DOMException('secreto','TimeoutError');});
  assert.equal(d.estado,'tempo_esgotado');assert(!JSON.stringify(d).includes('secreto'));
 }
});
test('Cloudflare diferencia 3036, 3040, conta bloqueada e modelo pago',async()=>{
 for(const [code,esperado] of [[3036,'limite_provedor'],[3040,'indisponibilidade_temporaria'],[3023,'conta_bloqueada'],[5035,'bloqueio_financeiro'],[5007,'modelo_indisponivel'],[3007,'tempo_esgotado']]){
  assert.equal(classificarCloudflare({code}),esperado);assert.equal(classificarCloudflare(Error('falha '+code)),esperado);
  const e={...env(),RADAR_IA_CLOUDFLARE_TESTE:'true',RADAR_IA_CF_PLANO_FREE:'true',RADAR_IA_CF_FREE_ATE:new Date(Date.now()+DIA).toISOString(),RADAR_AI:{run:async()=>{throw Error('secret '+code)}}};
  const r=await diagnosticoCF(e);assert.equal(r.estado,esperado);assert(!JSON.stringify(r).includes('secret'));
 }
});
test('Retry-After aceita segundos ou data válida e ignora entrada inválida',()=>{
 const agora=Date.UTC(2026,11,28);
 assert.equal(esperaHTTP(erro(429,'60'),agora),agora+60000);
 assert.equal(esperaHTTP(erro(503,new Date(agora+2*DIA).toUTCString()),agora),agora+2*DIA);
 for(const v of ['nonsense','0','9'.repeat(50)])assert.equal(esperaHTTP(erro(429,v),agora),null);
 assert.equal(esperaHTTP(erro(400,'60'),agora),null);
});
test('espera maior que 24h persiste e vale para diagnóstico e campanha',async()=>{
 const agora=Date.now(),db=sql(),e=env(),or=new TesteOpenRouter(db,e);let calls=0;
 const r=await(await or.executar(agora,async()=>{calls++;return erro(429,'172800')})).json();
 const ate=Date.parse(r.proximaPermitida);assert(ate>=agora+2*DIA);
 assert.equal((await new TesteOpenRouter(db,e).executar(agora+DIA,async()=>{calls++;throw Error()})).status,429);
 const camp=new CampanhaAI(db,e);assert.equal(camp.statusProvedor('openrouter',agora+DIA).estado,'intervalo_minimo');
 assert.equal(camp.statusProvedor('openrouter',ate).estado,'disponivel');
 assert.equal(camp.statusProvedor('openrouter',agora+DIA).ultimaTentativa,new Date(agora).toISOString());assert.equal(calls,1);
});
test('espera curta não reduz proteção mínima nem repete operação',async()=>{
 const agora=Date.now(),db=sql(),o=new TesteOpenRouter(db,env());let n=0;
 const r=await(await o.executar(agora,async()=>{n++;return erro(503,'1')})).json();
 assert.equal(Date.parse(r.proximaPermitida),agora+DIA);
 assert.equal((await o.executar(agora+DIA-1,async()=>{n++;throw Error()})).status,429);
 assert.equal(n,1);
});
test('campanha com 503 usa próximo gratuito; espera também obriga diagnóstico individual',async()=>{
 const agora=Date.now(),db=sql(),c=new CampanhaAI(db,env());let n=0;
 const r=await(await c.executar('real',agora,async(url)=>{n++;if(url.includes('openrouter'))return erro(503,'172800');return Response.json({model:'openai/gpt-oss-20b',choices:[{message:{content:'{"id":"DEMO_A","angulo":"economia"}'}}]});})).json();
 assert.equal(r.provedor,'groq');assert.equal(r.publicar,false);assert.equal(r.tentativas[1].estado,'indisponibilidade_temporaria');assert.equal(n,2);
 assert.equal((await new TesteOpenRouter(db,env()).executar(agora+DIA,async()=>{n++;throw Error()})).status,429);assert.equal(n,2);
});
test('exigência de Cloudflare pago bloqueia o lote antes de chamar outro provedor',async()=>{
 const agora=Date.now(),db=sql(),e={...env(),RADAR_IA_CLOUDFLARE_TESTE:'true',RADAR_IA_CF_PLANO_FREE:'true',RADAR_IA_CF_FREE_ATE:new Date(agora+DIA).toISOString(),RADAR_AI:{run:async()=>{throw Error('5035')}}};let n=0;
 const r=await(await new CampanhaAI(db,e).executar('real',agora,async()=>{n++;throw Error()})).json();
 assert.equal(r.estado,'indisponivel');assert.equal(r.tentativas.length,1);assert.equal(r.tentativas[0].estado,'bloqueio_financeiro');assert.equal(n,0);assert.equal(r.anuncio,null);
});
