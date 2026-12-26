let tempo=Date.parse('2026-12-26T10:00:00Z'); Date.now=()=>tempo; const avancar=()=>tempo+=1800000;
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{Fila} from './worker.js';
const db=new DatabaseSync(':memory:');
const sql={exec(query,...args){
  const rows=db.prepare(query).all(...args);
  return {toArray:()=>rows};
}};
const env={RADAR_ADMIN:'teste',TELEGRAM_BOT_TOKEN:'falso'};
const fila=new Fila({storage:{sql}},env);
env.FILA={idFromName:x=>x,get:()=>fila};
const api=(link,key='teste',horario=0)=>worker.fetch(new Request('https://local/api/ofertas',{
  method:link?'POST':'GET',headers:{Authorization:'Bearer '+key},
  body:link?JSON.stringify({titulo:'Teste',link,horario:new Date(horario).toISOString()}):undefined
}),env);
let chamadas=0, status=200;
globalThis.fetch=async (_,opts)=>{
  chamadas++;
  assert.match(JSON.parse(opts.body).text,/aff=123/);
  if(status===0) throw Error();
  if(status===429) return Response.json({ok:false,parameters:{retry_after:86400}},{status});
  return Response.json(status===200?{ok:true,result:{message_id:1}}:{ok:false},{status});
};
const link='https://example.invalid/?aff=123';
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
 body:JSON.stringify({titulo:'Teste',link:link+'foto',foto:img,horario:'1970-01-01'})
}),env);
assert.equal((await adicionarFoto(foto.replace('.com/','.com.invalid/'))).status,400);
assert.equal((await adicionarFoto(foto)).status,200);
await fila.processar();
assert.equal(chamadas,anterior);
await controle(false);
let fotoEnviada;
globalThis.fetch=async (url,opts)=>{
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
