import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from './worker.js';
import {selecionarOfertas} from './selecao.js';
const agora=Date.now(),hora=3600000;
const base={provedor:'mercadolivre',titulo:'Oferta fictícia',preco:30,precoOriginal:60,comissao:10,avaliacao:4.7,vendidos:1000,disponivel:true,verificadoEm:agora,validade:agora+8*hora};
const produto=(id,extra={})=>({...base,id,...extra});
test('pontuação usa comissão percentual e valor indicativo sem prever vendas',()=>{
 const r=selecionarOfertas([produto('A'),produto('B',{preco:150,precoOriginal:300}),produto('C',{preco:400,precoOriginal:800}),produto('D',{preco:4000,precoOriginal:8000})],{agora});
 const p=Object.fromEntries(r.selecionados.map(x=>[x.id,x]));
 assert.equal(p.A.comissaoEstimada,3);assert.equal(p.B.comissaoEstimada,15);
 assert(p.B.pontuacao>p.A.pontuacao);
 assert.equal(p.C.pontuacao,p.D.pontuacao);assert.equal(p.C.componentes.valorComissao,25);
 assert(Object.values(p.B.componentes).every(x=>x>=0));
 assert(p.B.pontuacao<=100);assert.equal(p.B.estado,'aguarda_link_validado');
});
test('observação mais recente de indisponibilidade impede reaproveitar oferta antiga',()=>{
 for(const lista of [[produto('A',{verificadoEm:agora-100}),produto('A',{disponivel:false})],[produto('A',{disponivel:false}),produto('A',{verificadoEm:agora-100})]]){
 const r=selecionarOfertas(lista,{agora});assert.equal(r.elegiveis,0);assert.equal(r.rejeitados.indisponivel,1);assert.equal(r.rejeitados.duplicado,1);
 }
});
test('migração aditiva, identidade persistida em lote e rascunho, reavaliação bloqueia novo link',async()=>{
 const db=new DatabaseSync(':memory:');
 // Banco legado sem a coluna nova: não toca dados antigos nem horários.
 db.exec("CREATE TABLE ofertas(id INTEGER PRIMARY KEY,titulo TEXT,link TEXT UNIQUE,horario INTEGER,estado TEXT DEFAULT 'agendada',tentativas INTEGER DEFAULT 0,erro TEXT,atualizado INTEGER,real_envio INTEGER,validade INTEGER,publicacao_json TEXT)");
 db.prepare("INSERT INTO ofertas(id,titulo,link,horario,estado,real_envio,validade,atualizado) VALUES(1,'Legado','https://meli.la/legado',?,'publicada',1,?,?)").run(agora-1000,agora+hora,agora-1000);
 const sql={exec(q,...p){const rows=db.prepare(q).all(...p);return {toArray:()=>rows}}};
 const storage={sql,transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={RADAR_ADMIN:'ficticio',PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',MONITOR_INSCRITOS:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
 const fila=new Fila({storage},env);env.FILA={idFromName:x=>x,get:()=>fila};
 let rede=0;const original=globalThis.fetch;globalThis.fetch=async()=>{rede++;throw Error('Rede proibida')};
 const post=(path,body)=>worker.fetch(new Request('https://local'+path,{method:'POST',headers:{Authorization:'Bearer ficticio','Content-Type':'application/json'},body:JSON.stringify(body)}),env);
 const lot=(items)=>post('/api/ofertas',{acao:'lote',itens:items,modo:'teste',horario:new Date(agora+hora).toISOString(),validade:new Date(agora+8*hora).toISOString(),intervalo:30});
 const item=(produtoId,sufixo)=>({produtoId,titulo:'Item fictício',link:'https://meli.la/'+sufixo});
 const draft=(produtoId,sufixo,h=3)=>({...item(produtoId,sufixo),chamada:'Oferta fictícia',preco:'R$ 30',foto:'https://http2.mlstatic.com/D_NQ_NP_12345-O.jpg',conferida:true,horario:new Date(agora+h*hora).toISOString(),validade:new Date(agora+8*hora).toISOString()});
 const salvar=d=>post('/api/rascunhos',{acao:'salvar',itens:[d]});
 try{
  assert.equal(db.prepare('SELECT titulo,produto_id FROM ofertas WHERE id=1').get().produto_id,null);
  const id='MLB12345678',id2='MLB12345679',id3='MLB12345680';
  let r=await lot([item(id.toLowerCase(),'ficticioA'),item(id,'ficticioB')]);
  assert.equal(r.status,200);assert.deepEqual((await r.json()).resultadoLote,{agendadas:1,duplicadas:1});
  assert.equal(db.prepare('SELECT produto_id FROM ofertas WHERE id=2').get().produto_id,id);
  const prep=await(await post('/api/reposicao/preparar',{itens:[{...produto(id),link:'https://meli.la/ficticioC'}],validade:agora+8*hora})).json();
  assert.equal(prep.rejeitados.produto_ja_cadastrado,1);
  assert.equal((await salvar(draft(id,'ficticioD'))).status,409);
  r=await salvar(draft(id2,'ficticioE'));assert.equal(r.status,200);const d=(await r.json()).rascunhos[0];assert.equal(d.produtoId,id2);
  assert.equal((await salvar(draft(id2,'ficticioF'))).status,409);
  r=await lot([item(id2,'ficticioG')]);assert.equal((await r.json()).resultadoLote.duplicadas,1);
  r=await post('/api/rascunhos',{acao:'aprovar',itens:[{id:d.id,revisao:d.revisao}],confirmado:true,modo:'teste'});assert.equal(r.status,200);
  assert.equal(db.prepare('SELECT produto_id FROM ofertas WHERE link=?').get('https://meli.la/ficticioE').produto_id,id2);
  r=await lot([item(id2,'ficticioH'),item(id3,'ficticioI')]);assert.deepEqual((await r.json()).resultadoLote,{agendadas:1,duplicadas:1});
  assert.equal((await lot([item('INVALIDO','ficticioJ')])).status,400);
  // O banco antigo e os modos de operação continuam preservados.
  assert.equal(db.prepare('SELECT titulo FROM ofertas WHERE id=1').get().titulo,'Legado');
  assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,4);
  assert.equal(env.PUBLICAR,'false');assert.equal(rede,0);
  new Fila({storage},env);assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,4);
 }finally{globalThis.fetch=original;db.close()}
});
