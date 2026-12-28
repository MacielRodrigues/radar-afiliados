import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from '../worker.js';
import {CampanhaAI} from './campanha-ai.mjs';
import {preparoGroq,MODELO_GROQ} from './groq.mjs';
const origem='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const agora=Date.now(),DIA=86400000;
const sql=()=>{const db=new DatabaseSync(':memory:');return {exec(q,...a){const r=db.prepare(q).all(...a);return {toArray:()=>r};}};};
const env=()=>({RADAR_ADMIN:'teste',PUBLICAR:'false',RADAR_IA_PREVIEW_ORIGIN:origem,RADAR_IA_CAMPANHA_TESTE:'true',RADAR_IA_GROQ_TESTE:'true',RADAR_IA_GROQ_PLANO_FREE:'true',RADAR_IA_GROQ_FREE_ATE:new Date(agora+2*DIA).toISOString(),RADAR_GROQ_API_KEY:'gsk_'+'x'.repeat(40),RADAR_IA_OPENROUTER_TESTE:'true',RADAR_OPENROUTER_API_KEY:'sk-or-v1-'+'x'.repeat(40),RADAR_IA_CLOUDFLARE_TESTE:'true',RADAR_IA_CF_PLANO_FREE:'true',RADAR_IA_CF_FREE_ATE:new Date(agora+2*DIA).toISOString(),RADAR_AI:{run:async()=>{throw Error('Cloudflare não pode ser chamado')}},RADAR_RATE_LIMIT:{limit:async()=>({success:true})}});
const escolha='{"id":"DEMO_A","angulo":"economia"}';
const ok=()=>Response.json({model:MODELO_GROQ,choices:[{message:{content:escolha}}]});
test('preparo de Groq só retorna indicadores e nunca a credencial',()=>{
 const e=env(),p=preparoGroq(e,agora);
 assert.deepEqual(Object.keys(p).sort(),['ativado','credencialConfigurada','modelo','planoFreeConfirmado','preview','validadePlano']);
 assert.equal(p.credencialConfigurada,true);assert.equal(p.planoFreeConfirmado,true);
 assert(!JSON.stringify(p).includes(e.RADAR_GROQ_API_KEY));
 e.RADAR_IA_GROQ_FREE_ATE='2020-01-01';e.RADAR_GROQ_API_KEY='malformada';e.RADAR_IA_GROQ_TESTE='false';
 const b=preparoGroq(e,agora);assert.equal(b.planoFreeConfirmado,false);assert.equal(b.validadePlano,null);assert.equal(b.credencialConfigurada,false);assert.equal(b.ativado,false);
});
test('modo Groq exclusivo chama uma vez, mesmo com outros provedores habilitados',async()=>{
 let n=0,cf=0;const e=env();e.RADAR_AI.run=async()=>{cf++;throw Error('não chamar')};
 const c=new CampanhaAI(sql(),e);
 const r=await(await c.executar('real_groq',agora,async(url,opt)=>{n++;assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');assert.equal(JSON.parse(opt.body).model,MODELO_GROQ);return ok()})).json();
 assert.equal(r.provedor,'groq');assert.equal(r.estado,'aprovado');assert.equal(r.publicar,false);assert.equal(r.anuncio.link,null);assert.equal(r.tentativas.length,1);assert.equal(n,1);assert.equal(cf,0);
 assert.equal(c.statusProvedor('openrouter').ultimaTentativa,null);assert.equal(c.statusProvedor('cloudflare').ultimaTentativa,null);
});
test('modo exclusivo sem plano confirmado, chave ou flag não chama nenhuma IA',async()=>{
 for(const [k,v] of [['RADAR_IA_GROQ_TESTE','false'],['RADAR_IA_GROQ_PLANO_FREE','false'],['RADAR_GROQ_API_KEY',undefined],['RADAR_IA_GROQ_FREE_ATE','2020-01-01']]){
  const e=env();e[k]=v;let n=0;e.RADAR_AI.run=async()=>{n++;throw Error()};const c=new CampanhaAI(sql(),e);
  const r=await(await c.executar('real_groq',agora,async()=>{n++;throw Error()})).json();
  assert.equal(r.estado,'indisponivel');assert.equal(r.tentativas.length,1);assert.equal(r.anuncio,null);assert.equal(n,0);
 }
});
test('erro 503 do Groq não chama outro provedor, reserva compartilhada',async()=>{
 let n=0,cf=0;const e=env();e.RADAR_AI.run=async()=>{cf++;throw Error()};const db=sql(),c=new CampanhaAI(db,e);
 const r=await(await c.executar('real_groq',agora,async()=>{n++;return new Response(null,{status:503,headers:{'Retry-After':'172800'}})})).json();
 assert.equal(r.tentativas[0].estado,'indisponibilidade_temporaria');assert.equal(r.tentativas.length,1);
 const c2=new CampanhaAI(db,e);assert.equal(c2.statusProvedor('groq',agora+DIA).estado,'intervalo_minimo');
 const r2=await(await c2.executar('real_groq',agora+DIA,async()=>{n++;return ok()})).json();assert.equal(r2.tentativas[0].estado,'intervalo_minimo');assert.equal(n,1);assert.equal(cf,0);
});
test('rota exclusiva exige administração, prévia e confirmação; não publica',async()=>{
 const e=env(),db=sql(),f=new Fila({storage:{sql:db}},e);e.FILA={idFromName:x=>x,get:()=>f};let n=0;
 const old=globalThis.fetch;globalThis.fetch=async(url)=>{n++;assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');return ok()};
 const req=(verbo,chave,body,base=origem)=>worker.fetch(new Request(base+'/api/ia/campanha/teste',{method:verbo,headers:{Authorization:'Bearer '+chave},body:body?JSON.stringify(body):undefined}),e);
 try{
  assert.equal((await req('POST','errada',{modo:'real_groq',confirmar:true})).status,401);
  assert.equal((await req('POST','teste',{modo:'real_groq',confirmar:true},'https://radar-afiliados.rmaciel277.workers.dev')).status,403);
  assert.equal((await req('POST','teste',{modo:'real_groq',confirmar:false})).status,400);
  assert.equal((await req('POST','teste',{modo:'real_groq',confirmar:true,prompt:'x'})).status,400);
  const status=await(await req('GET','teste')).json();assert.equal(status.preparoGroq.credencialConfigurada,true);assert(!JSON.stringify(status).includes(e.RADAR_GROQ_API_KEY));assert.equal(n,0);
  const r=await(await req('POST','teste',{modo:'real_groq',confirmar:true})).json();assert.equal(r.provedor,'groq');assert.equal(n,1);assert.equal(db.exec('SELECT count(*) AS n FROM ofertas').toArray()[0].n,0);
  const outra=await(await req('POST','teste',{modo:'real_groq',confirmar:true})).json();assert.equal(outra.tentativas[0].estado,'intervalo_minimo');assert.equal(n,1);
 }finally{globalThis.fetch=old;}
});
