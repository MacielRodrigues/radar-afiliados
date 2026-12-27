import assert from 'node:assert/strict';
import {captarShopee, normalizarProduto} from './captacao.js';
import worker from './worker.js';
const agora=Date.now(), sec=Math.floor(agora/1000);
const env={RADAR_RATE_LIMIT:{limit:async()=>({success:true})},RADAR_ADMIN:'teste',SHOPEE_APP_ID:'123',SHOPEE_APP_SECRET:'ficticio'};
const item=(itemId,alt={})=>({itemId,productName:'Produto fictício',priceMin:'20.00',priceMax:'25.00',commissionRate:'0.1',
 sales:50,ratingStar:'4.8',priceDiscountRate:30,periodStartTime:sec-1,periodEndTime:sec+600,
 productLink:'https://shopee.com.br/produto-i.1.'+itemId,offerLink:'https://s.shopee.com.br/abc',...alt});
const resp=(nodes,hasNextPage)=>Response.json({data:{productOfferV2:{nodes,pageInfo:{hasNextPage}}}});
let calls=0;
const mock=async(url,req)=>{
  calls++;assert.equal(url,'https://open-api.affiliate.shopee.com.br/graphql');
  assert.match(req.headers.Authorization,/^SHA256 Credential=123,/);
  assert.match(JSON.parse(req.body).query,new RegExp('page:'+calls+',limit:20'));
  return calls===1?resp([item(1),item(2,{periodEndTime:sec-1}),item(3,{productLink:'https://shopee.com.br.evil.invalid/x'})],true):
    resp([item(1),item(4)],true);
};
assert.equal((await captarShopee(env,mock,agora)).chamadas,0);
env.SHOPEE_ENABLED='true';
assert.equal((await captarShopee(env,mock,agora)).estado,'captacao_desativada');
env.SHOPEE_CAPTACAO_ENABLED='true';
const r=await captarShopee(env,mock,agora);
assert.equal(calls,2);assert.equal(r.maisPaginas,true);assert.equal(r.recebidos,5);
assert.equal(r.descartados,3);assert.deepEqual(r.produtos.map(x=>x.id),['1','4']);
assert.equal(r.produtos[0].taxaComissaoInformada,0.1);
assert.equal(r.produtos[0].estado,'aguarda_validacao');assert.equal(r.publicacao,false);
assert.equal(normalizarProduto(item(1,{priceMin:'1e2'}),agora),null);
assert.equal(normalizarProduto(item(1,{itemId:9007199254740992}),agora),null);
assert.equal((await captarShopee(env,async()=>new Response(null,{status:429}),agora)).estado,'limite');
assert.equal((await captarShopee(env,async()=>resp([],null),agora)).estado,'resposta_invalida');
let k=0;const erro=await captarShopee(env,async()=>++k===1?resp([item(1)],true):new Response(null,{status:503}),agora);
assert.equal(erro.produtos.length,0);assert.equal(erro.chamadas,2);
const req=(auth,method='POST')=>new Request('https://local/api/shopee/captacao',{method,headers:{Authorization:auth}});
assert.equal((await worker.fetch(req('Bearer errado'),env)).status,401);
assert.equal((await worker.fetch(req('Bearer teste','GET'),env)).status,405);
const desativado=await (await worker.fetch(req('Bearer teste'),{...env,SHOPEE_CAPTACAO_ENABLED:'false'})).json();
assert.equal(desativado.chamadas,0);
console.log('OK captação: bloqueio padrão, paginação limitada, validade, domínio, duplicatas, formato, falhas e autenticação.');
