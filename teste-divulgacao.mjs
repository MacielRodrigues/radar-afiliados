import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from './worker.js';
import {CANAL,Divulgacao} from './divulgacao.js';
const db=new DatabaseSync(':memory:');
const sql={exec(q,...params){const rows=db.prepare(q).all(...params);return {toArray:()=>rows};}};
const env={RADAR_RATE_LIMIT:{limit:async()=>({success:true})},RADAR_ADMIN:'teste',TELEGRAM_BOT_TOKEN:'ficticio',PUBLICAR:'true'};
const fila=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>fila};
const req=(path,method='GET',key='teste')=>new Request('https://local'+path,{method,headers:{Authorization:'Bearer '+key}});
let calls=0, status=200;
const mock=async(url,opts)=>{
  calls++;assert.equal(url,'https://api.telegram.org/botficticio/sendMessage');assert.equal(opts.redirect,'error');
  const b=JSON.parse(opts.body);assert.ok(['-1001234567890','-1001234567891'].includes(b.chat_id));
  assert.match(b.text,/https:\/\/radar.example\/r\/telegram-parcerias/);assert.match(b.text,/comissão/);
  return status===200?Response.json({ok:true,result:{message_id:123}}):Response.json({ok:false},{status});
};
assert.equal((await worker.fetch(req('/api/divulgacao','GET','errado'),env)).status,401);
assert.equal((await worker.fetch(req('/api/divulgacao','POST'),env)).status,405);
const inicial=await (await worker.fetch(req('/api/divulgacao'),env)).json();
assert.equal(inicial.campanhas.length,10);assert.equal(inicial.automatico,false);
assert.equal((await fila.divulgacao.executar(mock)).chamadas,0);
for(const method of ['GET','GET','HEAD']){
 const r=await worker.fetch(req('/r/instagram-bio',method),env);
 assert.equal(r.status,302);assert.equal(r.headers.get('Location'),CANAL);
}
assert.equal((await worker.fetch(req('/r/nao-existe'),env)).status,404);
assert.equal((await worker.fetch(req('/r/instagram-bio','POST'),env)).status,405);
for(const id of ['catalogo-whatsapp','catalogo-instagram','catalogo-site']){
 const r=await worker.fetch(req('/r/'+id),env);
 assert.equal(r.status,302);assert.equal(r.headers.get('Location'),'/ofertas');
 const head=await worker.fetch(req('/r/'+id,'HEAD'),env);assert.equal(head.headers.get('Location'),'/ofertas');
}
const painel=await (await worker.fetch(req('/api/divulgacao'),env)).json();
assert.equal(painel.cliques,5);assert.equal(painel.campanhas.find(x=>x.id==='instagram-bio').cliques,2);
assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
env.DIVULGACAO_PUBLICAR='true';
env.DIVULGACAO_TELEGRAM_CHAT_IDS='-1005761750533,@grupo,-1001234567890,-1001234567891';
assert.equal((await fila.divulgacao.executar(mock)).chamadas,0);
env.DIVULGACAO_BASE_URL='https://radar.example';
const results=await Promise.all([fila.divulgacao.executar(mock),fila.divulgacao.executar(mock)]);
assert.equal(calls,1);assert.ok(results.some(x=>x.estado==='enviado'));
assert.ok(results.some(x=>x.estado==='sem_destino_novo_ou_intervalo'));
const restaurado=new Divulgacao(sql,env);
assert.equal((await restaurado.executar(mock)).chamadas,0);
db.exec('UPDATE divulgacao_envios SET atualizado=0');
status=429;
assert.equal((await restaurado.executar(mock)).estado,'falhou');
db.exec('UPDATE divulgacao_envios SET atualizado=0');
assert.equal((await restaurado.executar(mock)).chamadas,0);
assert.equal(calls,2);
assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
console.log('OK: campanhas, links fixos, métricas agregadas, autenticação, consentimento configurável, intervalos, persistência, bloqueio de repetição e nenhuma publicação real.');
