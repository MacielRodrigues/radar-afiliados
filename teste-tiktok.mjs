import assert from 'node:assert/strict';
import worker from './worker.js';
let chamadas=0, fila=0;
globalThis.fetch=async()=>{chamadas++;throw Error('Rede nao permitida no teste');};
const env={RADAR_RATE_LIMIT:{limit:async()=>({success:true})},RADAR_ADMIN:'admin-ficticio',TIKTOK_APP_KEY:'key-ficticia',TIKTOK_APP_SECRET:'secret-ficticio',
  TELEGRAM_BOT_TOKEN:'token-ficticio',PUBLICAR:'true',TIKTOK_ENABLED:'true',
  FILA:{idFromName(){fila++;throw Error('Fila nao deve ser acessada');}}};
const base='https://radar.example';
const req=(p,auth=false,method='GET')=>worker.fetch(new Request(base+p,{method,headers:auth?{Authorization:'Bearer admin-ficticio'}:{}}),env);
let r=await req('/api/tiktok/status');
assert.equal(r.status,401);
r=await req('/api/tiktok/status',true,'POST');assert.equal(r.status,405);
r=await req('/api/tiktok/status',true);assert.equal(r.status,200);
const status=await r.json();assert.equal(status.credenciaisConfiguradas,true);
assert.deepEqual(status.escoposSelecionados,['creator.affiliate.info','creator.showcase.read']);
assert.equal(status.apiAtiva,false);assert.equal(status.autorizacaoAtiva,false);assert.equal(status.publicacaoAtiva,false);
assert.ok(!JSON.stringify(status).includes('secret-ficticio'));assert.ok(!JSON.stringify(status).includes('key-ficticia'));
assert.match(r.headers.get('cache-control'),/no-store/);
r=await req('/api/tiktok/callback?code=token_sensivel_ficticio&state=estado_ficticio');
assert.equal(r.status,503);assert.match(r.headers.get('referrer-policy'),/no-referrer/);
assert.ok(!(await r.text()).includes('token_sensivel_ficticio'));
r=await req('/api/tiktok/callback',false,'POST');assert.equal(r.status,405);
r=await req('/api/status',true);const geral=await r.json();assert.equal(geral.modo,'produção');assert.equal(geral.divulgacaoAutomatica,true);
assert.equal(chamadas,0);assert.equal(fila,0);
console.log('TikTok: 19 verificacoes aprovadas, nenhuma rede, nenhuma fila.');
