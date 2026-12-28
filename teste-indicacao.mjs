import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import worker,{Fila} from './worker.js';
import {CATALOGO_CANONICO} from './catalogo-publico.js';
const base=new URL(CATALOGO_CANONICO).origin,preview='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const db=new DatabaseSync(':memory:');
const sql={exec(q,...p){const rows=db.prepare(q).all(...p);return {toArray:()=>rows};}};
const env={RADAR_ADMIN:'teste-ficticio',PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
const fila=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>fila};
const get=(path,method='GET',admin=false,host=base)=>worker.fetch(new Request(host+path,{method,headers:admin?{Authorization:'Bearer teste-ficticio'}:{}}),env);
let rede=0;globalThis.fetch=async()=>{rede++;throw Error('Rede externa proibida')};
const agora=Date.now(),DIA=86400000;
for(const [id,titulo,estado,real,validade] of [[1,'Oferta A','publicada',1,agora+DIA],[2,'Expirada B','publicada',1,agora-1],[3,'Oferta C','publicada',1,agora+DIA],[4,'Rascunho D','simulada',0,agora+DIA]]){
 db.prepare('INSERT INTO ofertas(id,titulo,link,estado,real_envio,validade,atualizado,horario) VALUES(?,?,?,?,?,?,?,?)').run(id,titulo,'https://meli.la/ficticio'+id,estado,real,validade,agora-1000,agora-1000);
}
test('compartilhamento voluntário apenas na vitrine oficial; link de compra intacto',async()=>{
 const html=await(await get('/ofertas')).text();
 const link=base+'/r/indicacao-produto?oferta=1';
 assert(html.includes('data-copiar-oferta="'+link+'"'));
 assert(html.includes('https://wa.me/?text='));
 assert(html.includes('https://t.me/share/url?url='+encodeURIComponent(link)));
 assert(html.includes(encodeURIComponent(link)));
 assert.match(html,/data-oferta-id="1" href="https:\/\/meli\.la\/ficticio1"/);
 assert.doesNotMatch(html,/data-oferta-id="[24]"/);
 assert.doesNotMatch(await(await get('/ofertas','GET',false,preview)).text(),/data-copiar-oferta=/);
 assert.equal(rede,0);
});
test('redirecionamento interno validado, HEAD sem contagem e campanhas preservadas',async()=>{
 const r=await get('/r/indicacao-produto?oferta=1');assert.equal(r.status,302);assert.equal(r.headers.get('Location'),'/ofertas?oferta=1');
 assert.equal((await get('/r/indicacao-produto?oferta=1','HEAD')).status,302);
 for(const s of ['', '?oferta=0','?oferta=-1','?oferta=https%3A%2F%2Fevil.invalid','?oferta=999999999999999999','?oferta=1.5'])assert.equal((await get('/r/indicacao-produto'+s)).status,404);
 assert.equal((await get('/r/indicacao-produto?oferta=1','POST')).status,405);
 assert.equal((await get('/api/divulgacao')).status,401);
 const p=await(await get('/api/divulgacao','GET',true)).json();
 assert.equal(p.campanhas.length,10);assert.equal(p.indicacoes,1);assert.equal(p.cliques,1);assert.equal(p.conviteCatalogo,0);
 assert.equal(p.desempenho.canais.find(x=>x.canal==='Indicações').semana,1);
 assert.equal(p.cliquesProduto.total,0);assert.equal(rede,0);
});
test('a oferta atual é destacada; vencida ou indisponível cai na vitrine atual',async()=>{
 const h=await(await get('/ofertas?oferta=1')).text();
 assert.match(h,/Oferta indicada/);assert.match(h,/data-oferta-id="1"/);assert.doesNotMatch(h,/data-oferta-id="3"/);assert.match(h,/name="robots" content="noindex,follow"/);
 for(const id of [2,4,999]){
  const x=await(await get('/ofertas?oferta='+id)).text();
  assert.match(x,/não está mais disponível/);assert.match(x,/data-oferta-id="1"/);assert.match(x,/data-oferta-id="3"/);assert.doesNotMatch(x,/Expirada B|Rascunho D/);
 }
 assert.equal(rede,0);
});
test('copiar link funciona sem enviar evento de compra ou acessar rede',async()=>{
 let cb,copy=[],events=[],prompts=[];
 const script=await(await get('/catalogo-cliques.js')).text();
 vm.runInNewContext(script,{document:{addEventListener:(event,f)=>cb=f},navigator:{clipboard:{writeText:async x=>{copy.push(x)}}},prompt:(...x)=>prompts.push(x),fetch:(...x)=>{events.push(x);return Promise.resolve()}});
 const url=base+'/r/indicacao-produto?oferta=1',button={dataset:{copiarOferta:url},textContent:'Copiar link'},target={closest:s=>s==='button[data-copiar-oferta]'?button:null};
 cb({isTrusted:false,target});assert.equal(copy.length,0);cb({isTrusted:true,target});await Promise.resolve();await Promise.resolve();
 assert.deepEqual(copy,[url]);assert.equal(button.textContent,'Copiado!');assert.equal(events.length,0);assert.equal(prompts.length,0);assert.equal(rede,0);
});
