import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from './worker.js';
const db=new DatabaseSync(':memory:');
const sql={exec(q,...params){const rows=db.prepare(q).all(...params);return {toArray:()=>rows};}};
const env={RADAR_RATE_LIMIT:{limit:async()=>({success:true})},RADAR_ADMIN:'teste',PUBLICAR:'true',TELEGRAM_BOT_TOKEN:'ficticio',SHOPEE_APP_ID:'123',SHOPEE_APP_SECRET:'ficticio'};
const fila=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>fila};
const request=(method='POST',key='teste')=>new Request('https://local/api/shopee/fluxo',{method,headers:{Authorization:'Bearer '+key}});
let calls=0;
const sec=Math.floor(Date.now()/1000);
const item=(itemId,sales,alt={})=>({itemId,productName:'Produto fictício '+itemId,priceMin:'20',priceMax:'25',
 commissionRate:'0.15',sales,ratingStar:'4.8',priceDiscountRate:25,periodStartTime:sec-30,periodEndTime:sec+600,
 productLink:'https://shopee.com.br/item-i.123.'+itemId, ...alt});
let falhar=false;
globalThis.fetch=async (url,req)=>{
  calls++;assert.equal(url,'https://open-api.affiliate.shopee.com.br/graphql');
  const q=JSON.parse(req.body).query;
  if(q.includes('productOfferV2'))return Response.json({data:{productOfferV2:{nodes:[item(1,50),item(2,9000),
    item(3,10000,{ratingStar:'2'}),item(4,99999,{productLink:'https://shopee.com.br/item-i.123.99'})],pageInfo:{hasNextPage:false}}}});
  assert.ok(q.includes('generateShortLink'));
  if(falhar)return new Response(null,{status:429});
  assert.ok(q.includes('item-i.123.2'));
  return Response.json({data:{generateShortLink:{shortLink:'https://s.shopee.com.br/Ficticio2'}}});
};
assert.equal((await worker.fetch(request('POST','errado'),env)).status,401);
assert.equal((await (await worker.fetch(request(),env)).json()).chamadas,0);assert.equal(calls,0);
for(const k of ['SHOPEE_ENABLED','SHOPEE_CAPTACAO_ENABLED','SHOPEE_LINKS_ENABLED','SHOPEE_FLUXO_ENABLED'])env[k]='true';
const respostas=await Promise.all([worker.fetch(request(),env),worker.fetch(request(),env)]);
const resultados=await Promise.all(respostas.map(x=>x.json()));
const r=resultados.find(x=>x.estado==='aguarda_validacao');
assert.ok(r);assert.equal(r.previa.produto,'shopee:123:2');assert.equal(r.publicacao,false);assert.equal(r.agendadas,0);
assert.ok(resultados.some(x=>x.estado==='intervalo_minimo'));assert.equal(calls,2);
assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
const status=await (await worker.fetch(request('GET'),env)).json();assert.equal(status.totais[0].total,1);
assert.equal(calls,2);
db.exec("UPDATE shopee_fluxo SET iniciado=0");
falhar=true;
const segundo=await (await worker.fetch(request(),env)).json();
assert.equal(segundo.estado,'limite');assert.equal(calls,4);
assert.equal(db.prepare('SELECT count(*) n FROM shopee_previa').get().n,2);
db.exec("UPDATE shopee_fluxo SET iniciado=0");
const terceiro=await (await worker.fetch(request(),env)).json();
assert.equal(terceiro.estado,'sem_novos_candidatos');assert.equal(calls,5);
assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
console.log('OK fluxo: execução integrada, seleção, identidade, persistência, prevenção de duplicatas e concorrência, limite, zero publicações.');
