import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './worker.js';
const acessos=[];
const env={ASSETS:{fetch:async request=>{
 const path=new URL(request.url).pathname;acessos.push(path);
 if(path==='/divulgacao.html')return new Response(null,{status:307,headers:{Location:'/divulgacao'}});
 if(path==='/divulgacao')return new Response(request.method==='HEAD'?null:readFileSync('public/divulgacao.html','utf8'),{headers:{'Content-Type':'text/html'}});
 return new Response(null,{status:404});
}}};
for(const path of ['/divulgacao','/divulgacao.html']){
 const r=await worker.fetch(new Request('https://local'+path),env);
 assert.equal(r.status,200);assert.match(await r.text(),/Desempenho dos últimos 7 dias/);
 assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self' 'unsafe-inline'/);
 assert.match(r.headers.get('Cache-Control'),/no-store/);
 const h=await worker.fetch(new Request('https://local'+path,{method:'HEAD'}),env);
 assert.equal(h.status,200);assert.equal(await h.text(),'');
 assert.equal((await worker.fetch(new Request('https://local'+path,{method:'POST'}),env)).status,405);
}
assert.ok(acessos.every(p=>p==='/divulgacao'));
assert.equal((await worker.fetch(new Request('https://local/divulgacao.txt'),env)).status,404);
assert.equal((await worker.fetch(new Request('https://local/api/divulgacao'),env)).status,401);
assert.match(readFileSync('public/index.html','utf8'),/href="\/divulgacao"/);
console.log('OK rota canônica, compatibilidade do endereço antigo, CSP, cache e proteção do API.');
