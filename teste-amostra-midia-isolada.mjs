import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import worker,{Fila} from './worker-isolado.js';

test('amostra de mídia só no estúdio autenticado, não na fila ou catálogo',async()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows}}};
 const raw={RADAR_ISOLADO_ADMIN:'chave-ficticia-para-teste',RADAR_ISOLADO_MFA_SECRET:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
  RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
 const fila=new Fila({storage:{sql}},raw);
 raw.FILA={idFromName:x=>x,get:()=>fila};
 const req=(path,method='GET',headers={})=>worker.fetch(new Request('https://homologacao.invalid'+path,{method,headers}),raw);
 const auth={Authorization:'Bearer '+raw.RADAR_ISOLADO_ADMIN};
 try{
  assert.equal((await req('/api/divulgacao')).status,401);
  assert.equal((await req('/api/divulgacao','GET',auth)).status,401);
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const mac=createHmac('sha1',Buffer.from('12345678901234567890')).update(counter).digest();
  const code=String((mac.readUInt32BE(mac.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
  const login=await req('/api/admin/sessao','POST',{...auth,'X-Radar-Code':code});assert.equal(login.status,200);
  const {sessao}=await login.json();
  const r=await req('/api/divulgacao','GET',{...auth,'X-Radar-Session':sessao});assert.equal(r.status,200);
  const d=await r.json();assert.equal(d.materiais.length,1);assert.equal(d.materiais[0].id,900000001);
  assert.match(d.materiais[0].titulo,/fictício/);
  assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
  assert.doesNotMatch(await(await req('/ofertas')).text(),/Produto fictício/);
  const response=await req('/divulgacao');const html=await response.text();
  assert.match(html,/Renderizar PNG de teste/);new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 }finally{db.close()}
});
