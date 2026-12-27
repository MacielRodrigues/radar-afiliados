import assert from 'node:assert/strict';
import {selecionarOfertas} from './selecao.js';
import worker from './worker.js';
const agora=Date.now(), base={provedor:'shopee',titulo:'Produto fictício',preco:60,precoOriginal:100,comissao:12,
 avaliacao:4.7,vendidos:2000,disponivel:true,verificadoEm:agora,validade:agora+3600000};
const obj=(id,campos={})=>({...base,id,...campos});
const itens=[obj('a'),obj('b',{preco:90,comissao:2,vendidos:21}),obj('a',{verificadoEm:agora-1000}),
 obj('c',{validade:agora}),obj('d',{disponivel:false}),obj('e',{avaliacao:2}),obj('f',{preco:'60'}),
 obj('g'),obj('h',{verificadoEm:agora-3600001}),obj('i',{comissao:0}),obj('j',{preco:95})];
const r=selecionarOfertas(itens,{agora,jaPublicados:['shopee:g']});
assert.deepEqual(r.selecionados.map(x=>x.id),['a','b']);
assert.deepEqual(r.rejeitados,{duplicado:1,vencido_ou_desatualizado:2,indisponivel:1,criterios_minimos:3,dados_invalidos:1,ja_publicado:1});
assert.equal(r.selecionados[0].desconto,40);
assert.equal(r.selecionados[1].desconto,10);
assert.equal(r.selecionados[0].estado,'aguarda_link_validado');
assert.equal(selecionarOfertas(itens,{agora,limit:1}).selecionados.length,1);
assert.equal(selecionarOfertas([obj('x'),obj('x',{verificadoEm:agora-1,preco:30})],{agora}).selecionados[0].preco,60);
assert.throws(()=>selecionarOfertas(Array(201).fill(base)));
assert.throws(()=>selecionarOfertas([],{limit:0}));
const env={RADAR_RATE_LIMIT:{limit:async()=>({success:true})},RADAR_ADMIN:'controle',PUBLICAR:'true',TELEGRAM_BOT_TOKEN:'ficticio'};
let chamadas=0;
globalThis.fetch=()=>{chamadas++;throw Error('Rede não permitida');};
const req=(auth,body)=>new Request('https://teste.invalid/api/selecao/preview',{method:'POST',headers:{Authorization:auth},body:JSON.stringify(body)});
assert.equal((await worker.fetch(req('Bearer errado',{itens}),env)).status,401);
const res=await worker.fetch(req('Bearer controle',{itens}),env);
assert.equal(res.status,200);
assert.equal((await res.json()).modo,'simulacao');
assert.equal((await worker.fetch(req('Bearer controle',{itens:'erro'}),env)).status,400);
assert.equal(chamadas,0);
console.log('OK seleção: pontuação, filtros, validade, duplicação, limites, autenticação e zero chamadas externas.');
