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
  body:link?JSON.stringify({titulo:'Teste',link,horario:new Date(horario).toISOString(),modo:env.PUBLICAR==='true'?'real':'teste'}):undefined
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

const acao = (body,key='teste') => worker.fetch(new Request('https://local/api/ofertas',{
  method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify(body)
}),env);
const historico = async () => (await (await api()).json()).ofertas;
const sim = (await historico()).find(x=>x.estado==='simulada');
assert.equal((await acao({acao:'reagendar',id:sim.id,horario:new Date().toISOString(),modo:'real'})).status,409);
assert.equal((await acao({acao:'reagendar',id:sim.id,horario:new Date().toISOString(),modo:'teste'})).status,200);
assert.equal((await acao({acao:'cancelar',id:sim.id})).status,200);
assert.equal((await acao({acao:'cancelar',id:sim.id})).status,409);
assert.equal((await acao({acao:'reagendar',id:sim.id,horario:new Date().toISOString(),modo:'teste'},'errada')).status,401);
for(const estado of ['publicada','incerta']){
  const item = (await historico()).find(x=>x.estado===estado);
  assert.equal((await acao({acao:'reagendar',id:item.id,horario:new Date().toISOString(),modo:'teste'})).status,409);
}
env.PUBLICAR='true';
assert.equal((await acao({acao:'reagendar',id:sim.id,horario:new Date().toISOString()})).status,409);
assert.equal((await acao({acao:'reagendar',id:sim.id,horario:new Date().toISOString(),modo:'teste'})).status,409);
assert.equal((await acao({acao:'reagendar',id:sim.id,horario:new Date().toISOString(),modo:'real'})).status,200);
assert.equal((await historico()).find(x=>x.id===sim.id).real_envio,1);
console.log('OK cancelamento, reagendamento, modo explícito e proteção contra duplicação');
let liberar, iniciou;
const bloqueio = new Promise(resolve=>{ liberar=resolve; });
const inicio = new Promise(resolve=>{ iniciou=resolve; });
let concorrentes=0;
globalThis.fetch=async ()=>{
  concorrentes++;
  iniciou();
  await bloqueio;
  return Response.json({ok:true,result:{message_id:2}});
};
await api(link+'concorrente');
const envio=fila.processar();
await inicio;
await fila.processar();
assert.equal(concorrentes,1);
liberar();
await envio;
console.log('OK exclusão de envios concorrentes');

delete env.PUBLICAR;
let enviadosTeste = 0;
globalThis.fetch = async (_,opts)=>{
  enviadosTeste++;
  const body = JSON.parse(opts.body);
  assert.match(body.text,/teste real de envio/);
  assert.equal(body.chat_id,'-1005761750533');
  return Response.json({ok:true,result:{message_id:3}});
};
assert.equal((await (await fila.statusTesteReal()).json()).testeReal,'pendente');
await Promise.all([fila.testeRealUmaVez(),fila.testeRealUmaVez()]);
assert.equal(enviadosTeste,1);
assert.equal((await (await fila.statusTesteReal()).json()).testeReal,'enviado');
await fila.testeRealUmaVez();
assert.equal(enviadosTeste,1);
assert.equal((await (await worker.fetch(new Request('https://local/api/status'),env)).json()).divulgacaoAutomatica,false);
console.log('OK diagnóstico único sem ativar publicidade');

const agora = Date.now(), inicioLote = new Date(agora+60000).toISOString(), validade = new Date(agora+86400000).toISOString();
const dadosLote = {acao:'lote',modo:'teste',horario:inicioLote,validade,intervalo:30,itens:[
  {titulo:'Oferta A',link:'https://meli.la/teste-a'},
  {titulo:'Oferta B',link:'https://meli.la/teste-b'},
  {titulo:'Duplicada',link:'https://meli.la/teste-a'}
]};
const lr=await acao(dadosLote);
assert.equal(lr.status,200);
const ld=await lr.json();
assert.deepEqual(ld.resultadoLote,{agendadas:2,duplicadas:1});
assert.equal((await acao({...dadosLote,intervalo:1})).status,400);
assert.equal((await acao({...dadosLote,validade:inicioLote})).status,400);
assert.equal((await acao({...dadosLote,itens:[{titulo:'Inválido',link:'https://meli.la.example.invalid/'}]})).status,400);
assert.equal((await acao(dadosLote,'errada')).status,401);
const a=ld.ofertas.find(x=>x.titulo==='Oferta A'),b=ld.ofertas.find(x=>x.titulo==='Oferta B');
assert.equal(b.horario-a.horario,30*60000);
assert.equal(a.real_envio,0);
assert.equal(a.validade,Date.parse(validade));
db.prepare("UPDATE ofertas SET validade=? WHERE id=?").run(agora-1,a.id);
await fila.processar();
assert.equal((await historico()).find(x=>x.id===a.id).estado,'expirada');
assert.equal(enviadosTeste,1);
assert.equal((await (await fila.statusTesteReal()).json()).testeReal,'enviado');
console.log('OK lote, duplicação, validade, domínio oficial e preservação do diagnóstico');
env.PUBLICAR='true';
const real={...dadosLote,itens:[{titulo:'Oferta real de teste local',link:'https://meli.la/teste-real-lote'}]};
assert.equal((await acao(real)).status,409);
const rr=await acao({...real,modo:'real'});
assert.equal(rr.status,200);
assert.equal((await rr.json()).ofertas.find(x=>x.titulo==='Oferta real de teste local').real_envio,1);
delete env.PUBLICAR;
assert.equal((await fila.testeRealUmaVez()),false);
assert.equal(enviadosTeste,1);
console.log('OK confirmação do modo real no lote, sem publicar mensagens');
