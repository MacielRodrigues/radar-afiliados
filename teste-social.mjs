import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker,{Fila} from './worker.js';
const db=new DatabaseSync(':memory:'),sql={exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows}}};
const env={RADAR_ADMIN:'teste',RADAR_RATE_LIMIT:{limit:async()=>({success:true})},DIVULGACAO_PUBLICAR:'false'};
const f=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>f};
let rede=0;globalThis.fetch=async()=>{rede++;throw Error('Rede não permitida')};
db.prepare('INSERT INTO divulgacao_cliques(campanha,total) VALUES(?,?)').run('catalogo-whatsapp',12);
const base='https://radar-afiliados.rmaciel277.workers.dev';
const req=(path,method='GET',key='teste')=>worker.fetch(new Request(base+path,{method,headers:{Authorization:'Bearer '+key}}),env);
const painel=async()=> (await (await req('/api/divulgacao')).json());
const x=await painel();
assert.equal(x.campanhas.length,10);
assert.equal(x.campanhas.find(c=>c.id==='catalogo-whatsapp').cliques,12);
for(const id of ['catalogo-tiktok','catalogo-facebook']){
 const c=x.campanhas.find(c=>c.id===id);
 assert.equal(c.destino,'/ofertas');
 assert.equal(c.cliques,0);
 assert.equal((await req('/r/'+id,'HEAD')).headers.get('Location'),'/ofertas');
 assert.equal((await req('/r/'+id)).headers.get('Location'),'/ofertas');
 assert.equal((await req('/r/'+id,'POST')).status,405);
}
const y=await painel();assert.equal(y.cliques,14);
assert.equal(y.campanhas.find(c=>c.id==='catalogo-whatsapp').cliques,12);
assert.equal(y.desempenho.porOrigem.find(c=>c.id==='catalogo-tiktok').semana,1);
assert.equal(y.desempenho.porOrigem.find(c=>c.id==='catalogo-facebook').semana,1);
assert.equal((await req('/api/divulgacao','GET','invalida')).status,401);
assert.equal((await f.divulgacao.executar()).chamadas,0);
assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
const html=readFileSync('public/divulgacao.html','utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const elem={},download=[],canvas=[];
const document={getElementById:id=>(elem[id]??={}),createElement:tag=>{
 if(tag==='canvas'){const c={getContext:()=>({fillRect(){},fillText(){}}),toDataURL:()=> 'data:image/png;base64,FAKE'};canvas.push(c);return c;}
 if(tag==='a')return {click(){download.push(this.download)}};
 return {};
}};
const ctx=vm.createContext({document});vm.runInContext(script,ctx);
for(const c of x.campanhas){
 const url=base+c.caminho;
 for(const formato of ['completo','curto','roteiro']){
  const texto=ctx.textoCampanha(c,url,formato);
  assert.ok(texto.includes(url));assert.match(texto,/#Publicidade/);assert.match(texto,/comissão/);
 }
 ctx.arte(c,url,true);ctx.arte(c,url,false);
}
assert.equal(canvas.length,20);assert.equal(canvas[0].height,1920);assert.equal(canvas[0].width,1080);assert.equal(canvas[1].height,1080);
assert.match(download[0],/vertical\.png$/);
assert.match(html,/AMBIENTE DE TESTE — não compartilhe/);assert.match(html,/Copiar roteiro de 15 s/);
assert.equal(rede,0);
console.log('OK social: dez campanhas, métricas anteriores preservadas, novos destinos, textos/roteiros, artes 1080x1920 e 1080x1080 (canvas simulado), MFA/controle existente, zero rede.');
