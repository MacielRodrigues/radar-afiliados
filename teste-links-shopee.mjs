import assert from 'node:assert/strict';
import {gerarLinkShopee,origemShopee} from './links-shopee.js';
import worker from './worker.js';
const url='https://shopee.com.br/produto-ficticio-i.123.456?utm_source=outro#teste';
const env={RADAR_RATE_LIMIT:{limit:async()=>({success:true})},RADAR_ADMIN:'teste',SHOPEE_APP_ID:'123',SHOPEE_APP_SECRET:'ficticio'};
let chamadas=0;
const mock=async (destino,req)=>{
  chamadas++;assert.equal(destino,'https://open-api.affiliate.shopee.com.br/graphql');
  assert.equal(req.redirect,'error');assert.match(req.headers.Authorization,/^SHA256 Credential=123, Timestamp=\d+, Signature=[a-f0-9]{64}$/);
  const {query}=JSON.parse(req.body);
  assert.match(query,/generateShortLink/);assert.ok(query.includes('prod\u0075to-ficticio-i.123.456'));
  assert.ok(query.includes('subIds:["radar","telegram"]'));assert.ok(!query.includes('utm_source'));
  return Response.json({data:{generateShortLink:{shortLink:'https://s.shopee.com.br/Exemplo123'}}});
};
assert.equal((await gerarLinkShopee(env,url,mock)).chamada,false);
env.SHOPEE_ENABLED='true';
assert.equal((await gerarLinkShopee(env,url,mock)).estado,'geracao_desativada');
env.SHOPEE_LINKS_ENABLED='true';
for(const ruim of ['https://shopee.com.br.evil.invalid/produto-i.123.456','http://shopee.com.br/product/123/456','https://shope.ee/abc','https://shopee.com.br/redirect','https://x@shopee.com.br/product/1/2']){
  assert.equal((await gerarLinkShopee(env,ruim,mock)).estado,'origem_invalida');
}
assert.equal(chamadas,0);
assert.equal(origemShopee('https://shopee.com.br/product/123/456').itemId,'456');
assert.equal((await gerarLinkShopee({...env,SHOPEE_APP_SECRET:''},url,mock)).chamada,false);
const r=await gerarLinkShopee(env,url,mock);
assert.equal(chamadas,1);assert.equal(r.estado,'gerado_aguarda_validacao');assert.equal(r.publicacao,false);assert.equal(r.itemId,'456');
assert.equal(r.link,'https://s.shopee.com.br/Exemplo123');
assert.equal((await gerarLinkShopee(env,url,async()=>Response.json({data:{generateShortLink:{shortLink:'https://falso.invalid/a'}}}))).estado,'resposta_invalida');
assert.equal((await gerarLinkShopee(env,url,async()=>new Response(null,{status:429}))).estado,'limite');
assert.equal((await gerarLinkShopee(env,url,async()=>Response.json({errors:[{extensions:{code:10030}}]}))).estado,'limite');
assert.equal((await gerarLinkShopee(env,url,async()=>{throw Error('ficticio')})).estado,'indisponivel');
const request=(auth='Bearer teste',body={produto:url},method='POST')=>new Request('https://local/api/shopee/link',{method,headers:{Authorization:auth},...(method==='POST'?{body:JSON.stringify(body)}:{})});
assert.equal((await worker.fetch(request('Bearer ruim'),env)).status,401);
assert.equal((await worker.fetch(request('Bearer teste',{},'GET'),env)).status,405);
assert.equal((await worker.fetch(request('Bearer teste',{}),env)).status,400);
assert.equal((await worker.fetch(request('Bearer teste',{produto:'x'.repeat(4100)}),env)).status,413);
assert.equal((await (await worker.fetch(request(),{...env,SHOPEE_LINKS_ENABLED:'false'})).json()).chamada,false);
console.log('OK geração de links: assinatura, rastreio, bloqueio padrão, origem e retorno seguros, falhas e autenticação. Nenhuma chamada real.');
