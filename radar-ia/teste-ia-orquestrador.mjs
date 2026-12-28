import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Cotas,rotearSimulacao,planoOrganico,AGENTES,validarOferta} from './ia-orquestrador.mjs';
const agora=Date.UTC(2026,11,28,12);
const db=()=>new Cotas(new DatabaseSync(':memory:'));
const provider=(id,responder,extras={})=>({id,modo:'simulado',custo:0,habilitado:true,limite:2,responder,...extras});
const executar=(provedores,cotas=db(),extras={})=>rotearSimulacao({agente:'producao',provedores,cotas,entrada:{},agora,validar:v=>v?.ok===true,...extras});
test('fallback após falha e sem repetição do mesmo provedor',async()=>{
 let n=0;const a=provider('groq',()=>{n++;throw Error('falha');});
 const r=await executar([a,a,provider('gemini',()=>({ok:true}))]);assert.equal(n,1);assert.equal(r.estado,'simulado');assert.equal(r.tentativas.length,2);
});
test('bloqueia modelo pago, modo real, desativado e provedor desconhecido',async()=>{
 const bomb=()=>{assert.fail('chamada não autorizada');};
 const r=await executar([provider('groq',bomb,{custo:1}),provider('gemini',bomb,{modo:'real'}),provider('mistral',bomb,{habilitado:false}),provider('outro',bomb)]);assert.equal(r.estado,'indisponivel');assert.deepEqual(r.tentativas,[]);
});
test('quota persistente é reservada antes da tentativa, inclusive falha',async()=>{
 const c=db();let n=0;const p=provider('openrouter',()=>{n++;throw Error();},{limite:1});
 await executar([p],c);await executar([p],c);assert.equal(n,1);
});
test('resposta inválida provoca fallback limitado',async()=>{
 const r=await executar([provider('groq',()=>({ok:false})),provider('gemini',()=>null),provider('mistral',()=>({ok:true}))]);assert.equal(r.estado,'indisponivel');assert.equal(r.tentativas.length,2);
});
test('timeout usa fallback e não retorna detalhes internos',async()=>{
 const r=await executar([provider('groq',()=>new Promise(()=>{})),provider('gemini',()=>({ok:true}))]);assert.equal(r.estado,'simulado');assert.deepEqual(r.tentativas[0],{provedor:'groq',estado:'falha'});
});
const oferta={titulo:'Kit de ferramentas',link:'https://meli.la/abc123',validade:agora+3600000};
test('seis agentes, só rascunho, dados factuais, destinos únicos',()=>{
 const r=planoOrganico({oferta,canais:['telegram','instagram','telegram']},agora);assert.deepEqual(r.agentes.map(a=>a.id),AGENTES);assert.equal(r.publicar,false);assert.equal(r.custoIA,0);assert.match(r.agentes[3].legenda,/#Publicidade/);assert.match(r.agentes[3].legenda,/https:\/\/meli.la\/abc123/);assert.deepEqual(r.agentes[4].destinos,['telegram','instagram']);assert.equal(r.agentes[5].acessos,null);
});
test('bloqueia oferta vencida, URL enganosa e canal desconhecido',()=>{
 for(const link of ['http://meli.la/a','https://meli.la.evil/a','https://meli.la@evil/a','https://meli.la/a?secret=1'])assert.throws(()=>validarOferta({...oferta,link},agora));
 assert.throws(()=>validarOferta({...oferta,validade:agora},agora));assert.throws(()=>planoOrganico({oferta,canais:['spam']},agora));
});
