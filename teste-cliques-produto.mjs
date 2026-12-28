import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import worker,{Fila} from './worker.js';
import {CANAL} from './divulgacao.js';
const base='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const db=new DatabaseSync(':memory:');
const sql={exec(q,...p){const rows=db.prepare(q).all(...p);return {toArray:()=>rows};}};
const env={RADAR_ADMIN:'teste-ficticio',PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
const fila=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>fila};
const get=(path,method='GET',admin=false)=>worker.fetch(new Request(base+path,{method,headers:admin?{Authorization:'Bearer teste-ficticio'}:{}}),env);
const registrar=(body,extra={},method='POST')=>worker.fetch(new Request(base+'/api/catalogo/clique',{method,headers:{Origin:base,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',...extra},body:method==='POST'?JSON.stringify(body):undefined}),env);
const painel=async()=> (await (await get('/api/divulgacao','GET',true)).json());
let rede=0;globalThis.fetch=async()=>{rede++;throw Error('Rede externa proibida')};
const agora=Date.now(),DIA=86400000;
function oferta(id,titulo,link,estado,real,validade){
 db.prepare('INSERT INTO ofertas(id,titulo,link,estado,real_envio,validade,atualizado,horario) VALUES(?,?,?,?,?,?,?,?)').run(id,titulo,link,estado,real,validade,agora-1000,agora-1000);
}
test('11 origens existentes: destinos e contadores preservados, HEAD não soma',async()=>{
 const p=await painel();assert.equal(p.campanhas.length,10);
 for(const c of [...p.campanhas,{id:'catalogo-telegram',caminho:'/r/catalogo-telegram',destino:CANAL}]){
  const r=await get(c.caminho);assert.equal(r.status,302);assert.equal(r.headers.get('Location'),c.destino||CANAL);
  assert.equal((await get(c.caminho,'HEAD')).status,302);
 }
 const n=await painel();assert.equal(n.cliques,11);assert.equal(n.conviteCatalogo,1);assert(n.campanhas.every(c=>c.cliques===1));
 assert.equal(n.cliquesProduto.total,0);
});
test('produto: somente oferta elegível; link oficial permanece direto e script sem cookies',async()=>{
 oferta(1,'Fone fictício','https://meli.la/ficticio','publicada',1,agora+DIA);
 oferta(2,'Expirado','https://meli.la/expirado','publicada',1,agora-1);
 oferta(3,'Simulado','https://meli.la/simulado','simulada',0,agora+DIA);
 oferta(4,'Domínio inválido','https://example.invalid/abc','publicada',1,agora+DIA);
 const page=await get('/ofertas'),html=await page.text();
 assert.match(html,/data-oferta-id="1" href="https:\/\/meli\.la\/ficticio"/);
 assert.match(html,/<script src="\/catalogo-cliques\.js" defer>/);
 assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'self'/);
 assert.doesNotMatch(html,/data-oferta-id="[234]"/);
 const script=await(await get('/catalogo-cliques.js')).text();let cb,events=[];
 vm.runInNewContext(script,{document:{addEventListener:(event,f)=>{assert.equal(event,'click');cb=f}},fetch:(url,opt)=>{events.push({url,opt});return Promise.resolve()}});
 cb({isTrusted:false,target:{closest:selector=>selector==='a[data-oferta-id]'?{dataset:{ofertaId:'1'}}:null}});assert.equal(events.length,0);
 cb({isTrusted:true,target:{closest:selector=>selector==='a[data-oferta-id]'?{dataset:{ofertaId:'1'}}:null}});assert.equal(events.length,1);
 assert.equal(events[0].url,'/api/catalogo/clique');assert.equal(events[0].opt.credentials,'omit');assert.equal(events[0].opt.keepalive,true);
 assert.equal(events[0].opt.body,'{"id":1}');
 assert.equal((await registrar({id:1})).status,204);
 assert.equal((await registrar({id:1})).status,204);
 for(const id of [2,3,4,999])assert.equal((await registrar({id})).status,404);
 const status=await painel();assert.equal(status.cliques,11);assert.equal(status.cliquesProduto.total,2);
 assert.deepEqual(status.cliquesProduto.produtos,[{titulo:'Fone fictício',cliques:2}]);
 assert.equal((await get('/api/divulgacao')).status,401);
 assert.equal((await registrar({id:1,usuario:'x'})).status,400);
 assert.equal((await registrar({id:1},{Origin:'https://example.invalid'})).status,403);
 assert.equal((await registrar({id:1},{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await registrar({id:1},{'Content-Type':'text/plain'})).status,415);
 assert.equal((await registrar(undefined,{},'GET')).status,405);
 assert.equal((await painel()).cliquesProduto.total,2);
 env.RADAR_RATE_LIMIT={limit:async({key})=>({success:key!=='catalogo-clique-publico'})};
 assert.equal((await registrar({id:1})).status,429);
 assert.equal((await painel()).cliquesProduto.total,2);
 env.RADAR_RATE_LIMIT={limit:async()=>({success:true})};
 assert.equal(db.prepare('SELECT count(*) AS n FROM ofertas').get().n,4);
 assert.equal(rede,0);
});
test('retenção 90 dias e persistência; produtos não se misturam com campanha',()=>{
 db.prepare('INSERT INTO catalogo_cliques_produto VALUES(?,?,?)').run(1,'2020-01-01',50);
 fila.cliquesProduto.ultimaLimpeza=undefined;fila.cliquesProduto.limpar(agora);
 assert.equal(db.prepare("SELECT count(*) AS n FROM catalogo_cliques_produto WHERE dia='2020-01-01'").get().n,0);
 const nova=new Fila({storage:{sql}},env);
 assert.equal(nova.cliquesProduto.painel(agora).total,2);assert.equal(nova.divulgacao.painel(agora).cliques,11);
});
