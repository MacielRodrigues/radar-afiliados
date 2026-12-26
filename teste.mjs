let tempo=Date.parse('2026-12-26T10:00:00Z'); Date.now=()=>tempo; const avancar=()=>tempo+=1800000;
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{Fila} from './worker.js';
const db=new DatabaseSync(':memory:');
const sql={exec(query,...args){
  const rows=db.prepare(query).all(...args);
  return {toArray:()=>rows};
}};
const env={MELI_ACCESS_TOKEN:'fake',RADAR_ADMIN:'teste',TELEGRAM_BOT_TOKEN:'falso'};
const fila=new Fila({storage:{sql}},env);
env.FILA={idFromName:x=>x,get:()=>fila};
const api=(link,key='teste',horario=0)=>worker.fetch(new Request('https://local/api/ofertas',{
  method:link?'POST':'GET',headers:{Authorization:'Bearer '+key},
  body:link?JSON.stringify({anuncio:'MLB123',preco:'100',confirmado:'sim',titulo:'Teste',link,horario:new Date(horario).toISOString()}):undefined
}),env);
let chamadas=0, status=200;
globalThis.fetch=async (url,opts)=>{
  if(url.endsWith('/items/MLB123')) return Response.json({id:'MLB123',available_quantity:2,status:'active',price:100,currency_id:'BRL'});
  chamadas++;
  assert.match(JSON.parse(opts.body).text,/aff123/);
  if(status===0) throw Error();
  if(status===429) return Response.json({ok:false,parameters:{retry_after:86400}},{status});
  return Response.json(status===200?{ok:true,result:{message_id:1}}:{ok:false},{status});
};
const link='https://meli.la/aff123';
assert.equal((await api(null,'x')).status,401);
assert.equal((await api('http://example.invalid')).status,400);
assert.equal((await api(link)).status,200);
assert.equal((await api(link)).status,409);
await fila.processar();
avancar();
await api(link+'b','teste',Date.now()+86400000);
await api(link+"pendente");
env.PUBLICAR='true';
await fila.processar();
avancar();
assert.equal(chamadas,0);
await api(link+'c');
await Promise.all([fila.processar(),fila.processar()]);
assert.equal(chamadas,1);
avancar();
for(status of [429,403,0]){
  await api(link+status);
  await fila.processar();
  avancar();
}
await fila.processar();
avancar();
assert.equal(chamadas,4);
const dados=await (await api()).json();
assert.deepEqual(dados.ofertas.map(x=>x.estado).sort(),['agendada','agendada','falhou','incerta','publicada','simulada','simulada']);
console.log('OK',dados.totais);

delete env.PUBLICAR;
for (const nome of ['Radar_admin_key','RADAR_ADMIN_KEY']) {
  env[nome]='alternativa';
  assert.equal((await api(null,'alternativa')).status,401);
  delete env.RADAR_ADMIN;
  assert.equal((await api(null,'alternativa')).status,200);
  assert.equal((await api(null,'errada')).status,401);
  const status = await (await worker.fetch(new Request('https://local/api/status'),env)).json();
  assert.equal(status.painelConfigurado,true);
  assert.equal(status.divulgacaoAutomatica,false);
  delete env[nome];
  assert.equal((await api(null,'alternativa')).status,401);
  env.RADAR_ADMIN='teste';
}
console.log('OK autenticação e modo de teste');

import {selecionar,linkML} from './public/mercado.js';
const lote = selecionar([
 'A | R$ 1.000,00 | 900 | https://meli.la/testA',
 'B | 200 | 100 | https://meli.la/testB',
 'B | 200 | 100 | https://meli.la/testB',
 'C | 100 | 99 | https://meli.la/testC',
 'D | 100 | 70 | https://meli.la.invalid/testD',
 'E | 100 | -1 | https://meli.la/testE'
].join('\n'),10,0);
assert.deepEqual(lote.itens.map(o=>o.desconto),[50,10]);
assert.equal(Date.parse(lote.itens[1].horario),1800000);
assert.equal(lote.avisos.length,4);
assert.equal(linkML('https://meli.la@invalid.test/x'),false);
env.PUBLICAR='true';
const anterior=chamadas;
const simular = item=>worker.fetch(new Request('https://local/api/mercado-simulacao',{
  method:'POST',headers:{Authorization:'Bearer teste'},body:JSON.stringify(item)
}),env);
assert.equal((await simular({...lote.itens[0],link:'https://example.invalid/x'})).status,400);
assert.equal((await simular(lote.itens[0])).status,200);
assert.equal((await simular(lote.itens[0])).status,409);
await fila.processar();
avancar();
assert.equal(chamadas,anterior);
assert.equal((await (await api()).json()).ofertas.find(o=>o.titulo===lote.itens[0].titulo).estado,'simulada');
console.log('OK lote Mercado Livre sem envio');

import {lerCompartilhamento,preparar} from './public/mercado.js';
const texto='🔍 Busque no aplicativo: ABC123-9XYZ\n\n🔗 Ou acesse o link:\nhttps://meli.la/AbC123';
const rascunho=preparar(texto,'Produto','52,90','36,90','17');
assert.match(rascunho.ganho,/6,27/);
assert.match(rascunho.mensagem,/ABC123-9XYZ/);
assert.ok(rascunho.linha.endsWith('https://meli.la/AbC123'));
assert.throws(()=>lerCompartilhamento(texto+' https://example.invalid'));
assert.throws(()=>preparar(texto,'Item','50','30','101'));
assert.throws(()=>lerCompartilhamento('https://meli.la.evil.invalid/AbC'));

import { proximaJanela } from './public/mercado.js';
const fim=Date.parse('2026-12-27T01:30Z');
assert.equal(proximaJanela(fim),fim);
assert.equal(proximaJanela(fim+1),Date.parse('2026-12-27T10:00Z'));
const candidatos=selecionar([
 'A | 100 | 80 | https://meli.la/a | 5 | 4,5',
 'B | 100 | 80 | https://meli.la/b | 8 | 4,8',
 'C | 100 | 50 | https://meli.la/c | 4 | 4,9',
 'D | 100 | 50 | https://meli.la/d | 8 | 4,4'
].join('\n'),20,fim,{nota:4.5,taxa:5});
assert.deepEqual(candidatos.itens.map(i=>i.comissao),[8,5]);
assert.equal(Date.parse(candidatos.itens[1].horario),proximaJanela(fim+1));
const controle=(pausa,key='teste')=>worker.fetch(new Request('https://local/api/controle',{
 method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify({pausa})
}),env);
assert.equal((await controle(true,'x')).status,401);
assert.equal((await controle(true)).status,200);
assert.equal(new Fila({storage:{sql}},env).controle().pausa,1);
const foto='https://http2.mlstatic.com/exemplo.jpg';
const adicionarFoto=img=>worker.fetch(new Request('https://local/api/ofertas',{
 method:'POST',headers:{Authorization:'Bearer teste'},
 body:JSON.stringify({anuncio:'MLB123',preco:'100',confirmado:'sim',titulo:'Teste',link:link+'foto',foto:img,horario:'1970-01-01'})
}),env);
assert.equal((await adicionarFoto(foto.replace('.com/','.com.invalid/'))).status,400);
assert.equal((await adicionarFoto(foto)).status,200);
await fila.processar();
assert.equal(chamadas,anterior);
await controle(false);
let fotoEnviada;
globalThis.fetch=async (url,opts)=>{
  if(url.endsWith('/items/MLB123')) return Response.json({id:'MLB123',available_quantity:2,status:'active',price:100,currency_id:'BRL'});
  chamadas++;
  fotoEnviada=[url.endsWith('/sendPhoto'),JSON.parse(opts.body).photo,JSON.parse(opts.body).caption];
  return Response.json({ok:true,result:{message_id:2}});
};
tempo=Date.parse('2026-12-27T02:00Z');
await fila.processar();
assert.equal(chamadas,anterior);
tempo=Date.parse('2026-12-27T10:00Z');
await Promise.all([fila.processar(),fila.processar()]);
assert.equal(chamadas,anterior+1);
assert.deepEqual(fotoEnviada.slice(0,2),[true,foto]);
assert.ok(fotoEnviada[2].includes('Link de afiliado'));
console.log('OK seleção, pausa persistente, horário, concorrência e foto simulada');

const legado=new DatabaseSync(':memory:');
legado.exec("CREATE TABLE ofertas(id INTEGER PRIMARY KEY,titulo TEXT,link TEXT UNIQUE,horario INTEGER,estado TEXT,tentativas INTEGER,erro TEXT,atualizado INTEGER,real_envio INTEGER)");
const inserir=legado.prepare("INSERT INTO ofertas(titulo,estado,atualizado) VALUES(?,'simulada',?)");
for(let i=0;i<51;i++) inserir.run(String(i),i);
const antiga=new Fila({storage:{sql:{exec(query,...args){
  const rows=legado.prepare(query).all(...args);
  return {toArray:()=>rows};
}}}},env);
const pagina=await (await antiga.fetch(new Request('https://local/api/ofertas?pagina=1'))).json();
assert.equal(pagina.ofertas.length,1);
assert.equal(pagina.ofertas[0].titulo,'0');
assert.equal(pagina.ofertas[0].foto,'');
console.log('OK migração e histórico de 51 registros');

import {extrairOferta,importarMensagens} from './public/mercado.js';
const exemplo='Produto: Fone\nDe R$ 1.000,00 por R$ 700,00\nNota 4,8\nGanhos extras 17%\n'+texto;
assert.equal(extrairOferta(texto).produto,'');
assert.equal(extrairOferta(exemplo).taxa,'17');
assert.equal(extrairOferta(exemplo+'\n'+foto).foto,foto);
assert.equal(extrairOferta(texto+'\n12x de R$ 30,00 • 20% OFF').antes,'');
assert.equal(extrairOferta(texto+'\n20% OFF').taxa,'');
assert.equal(extrairOferta(exemplo+'\nPor R$ 60,00').agora,'');
const importacao=importarMensagens([exemplo,exemplo,texto.replace('AbC123','Outro')].join('\n---\n'));
assert.equal(importacao.linhas.length,1);
assert.equal(importacao.avisos.length,2);
assert.equal(selecionar(importacao.linhas[0],20,0,{nota:4.5,taxa:5}).itens[0].desconto,30);
assert.throws(()=>importarMensagens(Array(31).fill(exemplo).join('\n---\n')));
console.log('OK importação local de mensagens');

delete env.MELI_ACCESS_TOKEN;
const catalogo=(categoria,key='teste')=>worker.fetch(new Request('https://local/api/catalogo',{
  method:categoria===undefined?'GET':'POST',headers:{Authorization:'Bearer '+key},
  body:categoria===undefined?undefined:JSON.stringify({categoria})
}),env);
assert.equal((await catalogo('MLB123','errada')).status,401);
assert.equal((await catalogo('../')).status,400);
assert.equal((await (await catalogo('MLB123')).json()).configurada,false);
env.MELI_ACCESS_TOKEN='token-ficticio';
let pedidos=0;
globalThis.fetch=async(url,opts)=>{
  pedidos++;
  assert.ok(url.startsWith('https://api.mercadolibre.com/'));
  assert.equal(opts.headers.Authorization,'Bearer token-ficticio');
  if(url.includes('/highlights/'))return Response.json({content:[
    {type:'ITEM',id:'MLB100',position:1},{type:'ITEM',id:'MLB100'},
    {type:'PRODUCT',id:'MLB101'},{type:'USER_PRODUCT',id:'MLBU102'},
    {type:'ITEM',id:'MLB103'}]});
  const id=url.split('/').pop();
  return Response.json({id,title:'Produto',currency_id:'BRL',price:90,original_price:110,
    available_quantity:id==='MLB103'?0:1,status:'active'});
};
const antesDaBusca=fila.sql.exec('SELECT COUNT(*) AS n FROM ofertas').toArray()[0].n;
await fila.capturar();
const fonte=await (await catalogo()).json();
assert.equal(fonte.itens.length,3);
assert.equal(fonte.itens[0].preco,90);
assert.ok(!JSON.stringify(fonte).includes(env.MELI_ACCESS_TOKEN));
await fila.capturar();
assert.equal(pedidos,5);
tempo+=21600000;
await controle(true);
await fila.capturar();
assert.equal(pedidos,5);
await controle(false);
globalThis.fetch=async()=>new Response('segredo',{status:401});
await fila.capturar();
assert.match(fila.fonte().erro,/expirada/);
assert.equal(fila.fonte().itens.length,3);
assert.equal(fila.sql.exec('SELECT COUNT(*) AS n FROM ofertas').toArray()[0].n,antesDaBusca);
await catalogo('');
assert.equal(fila.fonte().categoria,'');
console.log('OK catálogo simulado, pausa, expiração e isolamento da fila');

import {buscarAutorizado} from './captura.js';
const oauth={MELI_CLIENT_ID:'fake',MELI_CLIENT_SECRET:'local',MELI_REFRESH_TOKEN:'r0'};
let renovacoes=0;
globalThis.fetch=async (url,opts)=>{
  if(url.endsWith('/items/MLB123')) return Response.json({id:'MLB123',available_quantity:2,status:'active',price:100,currency_id:'BRL'});
  if(url.endsWith('/oauth/token')){
    assert.equal(opts.body.get('refresh_token'),'r'+renovacoes);
    renovacoes++;
    return Response.json({access_token:'a'+renovacoes,refresh_token:'r'+renovacoes,expires_in:21600});
  }
  assert.equal(opts.headers.Authorization,'Bearer a'+renovacoes);
  return Response.json({content:[]});
};
await buscarAutorizado('MLB123',oauth,sql);
await buscarAutorizado('MLB123',oauth,sql);
assert.equal(renovacoes,1);
tempo+=21600001;
await buscarAutorizado('MLB123',oauth,sql);
assert.equal(renovacoes,2);
assert.ok(!JSON.stringify(fila.fonte()).includes('r2'));
console.log('OK renovação OAuth simulada');

// Callback OAuth exige estado, cookie, origem e uso único.
env.MELI_CLIENT_ID='123';
env.MELI_CLIENT_SECRET='fake-private';
env.MELI_REDIRECT_URI='https://local/oauth/callback';
const painel=(rota,body={},extra={})=>worker.fetch(new Request('https://local/api/'+rota,{
 method:'POST',headers:{Authorization:'Bearer teste',...extra},body:JSON.stringify(body)
}),env);
const iniciar=await painel('conectar');
const authUrl=new URL((await iniciar.json()).url);
const cookie=iniciar.headers.get('Set-Cookie').split(';')[0];
assert.equal(authUrl.searchParams.get('code_challenge_method'),'S256');
assert.ok(!authUrl.href.includes(env.MELI_CLIENT_SECRET));
const retorno='https://local/oauth/callback?code=teste&state='+authUrl.searchParams.get('state');
const voltar=(url,cookie)=>worker.fetch(new Request(url,{headers:{Cookie:cookie}}),env);
assert.equal((await voltar(retorno,'')).status,400);
assert.equal((await voltar(retorno+'x',cookie)).status,400);
let oauthVerificado=false;
globalThis.fetch=async(url,{body})=>{
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.get('code_verifier')));
  oauthVerificado=Buffer.from(bytes).toString('base64url')===authUrl.searchParams.get('code_challenge');
  return Response.json({access_token:'teste-privado',refresh_token:'outro-privado',expires_in:21600});
};
assert.equal((await voltar(retorno,cookie)).status,303);
assert.ok(oauthVerificado);
assert.equal((await voltar(retorno,cookie)).status,400);
assert.equal(fila.fonte().configurada,true);
assert.ok(!JSON.stringify(fila.fonte()).includes('privado'));

const testeCanal=()=>painel('canal-teste',{}, {'X-Radar-Teste':'confirmado'});
env.TELEGRAM_TEST_CHAT_ID='-100999999999';
env.PUBLICAR='true';
assert.equal((await testeCanal()).status,409);
env.PUBLICAR='false';
let privado=false,cartao=false;
globalThis.fetch=async(url,{body})=>{
 if(url.endsWith('/getChat'))return Response.json({ok:true,result:{id:Number(env.TELEGRAM_TEST_CHAT_ID),type:'channel',username:privado?undefined:'publico'}});
 cartao=body.get('photo').size>100 && body.get('chat_id')===env.TELEGRAM_TEST_CHAT_ID && !body.get('caption').includes('https');
 return Response.json({ok:true,result:{message_id:99}});
};
assert.equal((await testeCanal()).status,409);
assert.equal(cartao,false);
privado=true;
assert.equal((await testeCanal()).status,200);
assert.ok(cartao);
const ofertaTeste={titulo:'Teste',horario:'2026-01-01',link:'https://meli.la/testecancelar'};
assert.equal((await painel('ofertas',ofertaTeste)).status,200);
const idCancelar=db.prepare('SELECT id FROM ofertas WHERE link=?').get(ofertaTeste.link).id;
assert.equal((await painel('cancelar',{id:idCancelar})).status,204);
assert.equal((await painel('cancelar',{id:idCancelar})).status,409);

env.PUBLICAR='true';
assert.equal((await painel('ofertas',{...ofertaTeste,link:'https://meli.la/incompleta'})).status,400);
let envios=0;
db.exec("UPDATE ofertas SET estado='cancelada' WHERE estado='agendada'");
tempo=Date.parse('2026-12-28T10:00Z');
// Reinicia a sessão de teste após o salto do relógio.
db.prepare('UPDATE autorizacao SET expira=?').run(tempo+21600000);
for(const situacao of ['preco','estoque','falha','valida']){
 const link='https://meli.la/'+situacao;
 const item={...ofertaTeste,link,anuncio:'MLB123',preco:'37,90',confirmado:'sim'};
 assert.equal((await painel('ofertas',item)).status,200);
 globalThis.fetch=async(url,opts)=>{
   if(url.endsWith('/items/MLB123')){
     if(situacao==='falha')return new Response(null,{status:503});
     return Response.json({id:'MLB123',status:'active',price:situacao==='preco'?39:37.9,
       currency_id:'BRL',available_quantity:situacao==='estoque'?0:3});
   }
   envios++;
   return Response.json({ok:true,result:{message_id:8}});
 };
 await fila.processar();
 assert.equal(db.prepare('SELECT estado FROM ofertas WHERE link=?').get(link).estado,situacao==='valida'?'publicada':'revisar');
 avancar();
}
assert.equal(envios,1);
console.log('OK OAuth, cartão privado, cancelamento, preço, estoque e indisponibilidade');
const revisar=db.prepare("SELECT * FROM ofertas WHERE estado='revisar' LIMIT 1").get();
const nova={...ofertaTeste,revisao:revisar.id,anuncio:'MLB123',preco:'37,90',confirmado:'sim'};
assert.equal((await painel('ofertas',nova)).status,409);
nova.link=revisar.link;
assert.equal((await painel('ofertas',nova)).status,200);
assert.equal((await painel('ofertas',nova)).status,409);
assert.equal(db.prepare('SELECT count(*) AS n FROM revisoes').get().n,1);
console.log('OK reagendamento único com histórico');
