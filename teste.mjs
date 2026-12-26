import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{Fila} from './worker.js';
const db=new DatabaseSync(':memory:');
const sql={exec(query,...args){
  const rows=db.prepare(query).all(...args);
  return {toArray:()=>rows};
}};
const env={RADAR_ADMIN:'teste',TELEGRAM_BOT_TOKEN:'falso'};
const fila=new Fila({storage:{sql}},env);
env.FILA={idFromName:x=>x,get:()=>fila};
const api=(link,key='teste',horario=0)=>worker.fetch(new Request('https://local/api/ofertas',{
  method:link?'POST':'GET',headers:{Authorization:'Bearer '+key},
  body:link?JSON.stringify({titulo:'Teste',link,horario:new Date(horario).toISOString()}):undefined
}),env);
let chamadas=0, status=200;
globalThis.fetch=async (_,opts)=>{
  chamadas++;
  assert.match(JSON.parse(opts.body).text,/aff=123/);
  if(status===0) throw Error();
  return Response.json(status===200?{ok:true,result:{message_id:1}}:{ok:false},{status});
};
const link='https://example.invalid/?aff=123';
assert.equal((await api(null,'x')).status,401);
assert.equal((await api('http://example.invalid')).status,400);
assert.equal((await api(link)).status,200);
assert.equal((await api(link)).status,409);
await fila.processar();
await api(link+'b','teste',Date.now()+86400000);
await api(link+"pendente");
env.PUBLICAR='true';
await fila.processar();
assert.equal(chamadas,0);
await api(link+'c');
await Promise.all([fila.processar(),fila.processar()]);
assert.equal(chamadas,1);
for(status of [429,403,0]){
  await api(link+status);
  await fila.processar();
}
await fila.processar();
assert.equal(chamadas,4);
const dados=await (await api()).json();
assert.deepEqual(dados.ofertas.map(x=>x.estado).sort(),['agendada','agendada','falhou','incerta','publicada','simulada','simulada']);
console.log('OK',dados.totais);

delete env.PUBLICAR;
for (const nome of ['Radar_admin_key','RADAR_ADMIN_KEY']) {
  env[nome]='alternativa';
  assert.equal((await api(null,'alternativa')).status,401);
  delete env.RADAR_ADMIN;
  assert.equal((await api(null,'alternativa')).status,200);
  assert.equal((await api(null,'errada')).status,401);
  const status = await (await worker.fetch(new Request('https://local/api/status'),env)).json();
  assert.equal(status.painelConfigurado,true);
  assert.equal(status.divulgacaoAutomatica,false);
  delete env[nome];
  assert.equal((await api(null,'alternativa')).status,401);
  env.RADAR_ADMIN='teste';
}
console.log('OK autenticação e modo de teste');

import {selecionar,linkML} from './public/mercado.js';
const lote = selecionar([
 'A | R$ 1.000,00 | 900 | https://meli.la/testA',
 'B | 200 | 100 | https://meli.la/testB',
 'B | 200 | 100 | https://meli.la/testB',
 'C | 100 | 99 | https://meli.la/testC',
 'D | 100 | 70 | https://meli.la.invalid/testD',
 'E | 100 | -1 | https://meli.la/testE'
].join('\n'),10,0);
assert.deepEqual(lote.itens.map(o=>o.desconto),[50,10]);
assert.equal(Date.parse(lote.itens[1].horario),900000);
assert.equal(lote.avisos.length,4);
assert.equal(linkML('https://meli.la@invalid.test/x'),false);
env.PUBLICAR='true';
const anterior=chamadas;
const simular = item=>worker.fetch(new Request('https://local/api/mercado-simulacao',{
  method:'POST',headers:{Authorization:'Bearer teste'},body:JSON.stringify(item)
}),env);
assert.equal((await simular({...lote.itens[0],link:'https://example.invalid/x'})).status,400);
assert.equal((await simular(lote.itens[0])).status,200);
assert.equal((await simular(lote.itens[0])).status,409);
await fila.processar();
assert.equal(chamadas,anterior);
assert.equal((await (await api()).json()).ofertas.find(o=>o.titulo===lote.itens[0].titulo).estado,'simulada');
console.log('OK lote Mercado Livre sem envio');

import {lerCompartilhamento,preparar} from './public/mercado.js';
const texto='🔍 Busque no aplicativo: ABC123-9XYZ\n\n🔗 Ou acesse o link:\nhttps://meli.la/AbC123';
const rascunho=preparar(texto,'Produto','52,90','36,90','17');
assert.match(rascunho.ganho,/6,27/);
assert.match(rascunho.mensagem,/ABC123-9XYZ/);
assert.ok(rascunho.linha.endsWith('https://meli.la/AbC123'));
assert.throws(()=>lerCompartilhamento(texto+' https://example.invalid'));
assert.throws(()=>preparar(texto,'Item','50','30','101'));
assert.throws(()=>lerCompartilhamento('https://meli.la.evil.invalid/AbC'));
