import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './worker.js';
let acessos=0;
const env={ASSETS:{fetch:async()=>{acessos++;return new Response(null,{status:404});}}};
for(const path of ['/divulgacao','/divulgacao.html','/divulgacao/']){
 const r=await worker.fetch(new Request('https://local'+path),env);
 assert.equal(r.status,200);const html=await r.text();
 assert.equal(html,readFileSync('public/divulgacao.html','utf8'));
 assert.match(html,/Desempenho dos últimos 7 dias/);
 assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self' 'unsafe-inline'/);
 assert.match(r.headers.get('Cache-Control'),/no-store/);
 const h=await worker.fetch(new Request('https://local'+path,{method:'HEAD'}),env);
 assert.equal(h.status,200);assert.equal(await h.text(),'');
 assert.equal((await worker.fetch(new Request('https://local'+path,{method:'POST'}),env)).status,405);
}
assert.equal(acessos,0);
assert.equal((await worker.fetch(new Request('https://local/divulgacao.txt'),env)).status,404);
assert.equal((await worker.fetch(new Request('https://local/api/divulgacao'),env)).status,401);
assert.match(readFileSync('public/index.html','utf8'),/href="\/divulgacao"/);
assert.equal((await (await worker.fetch(new Request('https://local/api/status'),env)).json()).revisao,'painel-direto');
console.log('OK página direta mesmo sem ASSETS, três rotas, conteúdo igual, CSP, cache e API protegido.');
