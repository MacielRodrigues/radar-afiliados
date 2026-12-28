import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Fila} from './worker.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('fluxo integrado inédito: seleção assistida → rascunho → confirmação → Telegram simulado → catálogo → indicação → clique → kit → expiração',async()=>{
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows}}};
 const storage={sql,transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={RADAR_ADMIN:'chave-ficticia',TELEGRAM_BOT_TOKEN:'0:token-ficticio',PUBLICAR:'false',MONITOR_INSCRITOS:'false',DIVULGACAO_PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
 const fila=new Fila({storage},env);env.FILA={idFromName:x=>x,get:()=>fila};
 const base='https://radar-afiliados.rmaciel277.workers.dev',now=Date.now(),validade=now+3*3600000;
 const api=(path,body,auth=true)=>worker.fetch(new Request(base+path,{method:body?'POST':'GET',headers:{...(auth?{Authorization:'Bearer chave-ficticia'}:{}),...(body?{'Content-Type':'application/json',Origin:base,'Sec-Fetch-Site':'same-origin'}:{})},body:body?JSON.stringify(body):undefined}),env);
 const chamadas=[];const original=globalThis.fetch;
 globalThis.fetch=async(url,opt)=>{
  // Não existe caminho de rede real neste teste: apenas a resposta local fictícia.
  assert.equal(url,'https://api.telegram.org/bot0:token-ficticio/sendPhoto');
  chamadas.push(JSON.parse(opt.body));return Response.json({ok:true,result:{message_id:42}});
 };
 try{
  const bom={titulo:'Fone fictício da auditoria',link:'https://meli.la/auditoriaficticia',id:'MLB12345678',preco:60,precoOriginal:100,comissao:10,avaliacao:4.8,vendidos:400,disponivel:true,verificadoEm:now};
  const ruim={...bom,id:'MLB12345679',link:'https://meli.la/auditoriafraca',avaliacao:1};
  const prep=await(await api('/api/reposicao/preparar',{itens:[bom,ruim],validade})).json();
  assert.equal(prep.classificados,1);assert.equal(prep.sugeridos[0].link,bom.link);assert.equal(chamadas.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
  const draft={titulo:bom.titulo,chamada:'Confira a oferta fictícia',preco:'R$ 60,00',anterior:'R$ 100,00',desconto:'40%',detalhes:'4,8/5',link:bom.link,foto:'https://http2.mlstatic.com/D_NQ_NP_12345-O.jpg',conferida:true,horario:new Date(now+3600000).toISOString(),validade:new Date(validade).toISOString()};
  let r=await api('/api/rascunhos',{acao:'salvar',itens:[draft]});assert.equal(r.status,200);
  const {id,revisao}=(await r.json()).rascunhos[0];
  const aprovar={acao:'aprovar',itens:[{id,revisao}],modo:'real',confirmado:true};
  assert.equal((await api('/api/rascunhos',aprovar)).status,409);
  assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
  env.PUBLICAR='true'; // apenas ambiente em memória; fetch substituído acima.
  assert.equal((await api('/api/rascunhos',{...aprovar,confirmado:false})).status,400);
  assert.equal((await api('/api/rascunhos',aprovar)).status,200);
  assert.equal(chamadas.length,0);
  assert.equal((await api('/api/rascunhos',aprovar)).status,409);
  const oferta=db.prepare('SELECT * FROM ofertas').get();
  assert.equal(oferta.estado,'agendada');
  db.prepare('UPDATE ofertas SET horario=? WHERE id=?').run(now-1000,oferta.id);
  await fila.processar();await fila.processar();
  assert.equal(chamadas.length,1);assert.match(chamadas[0].caption,/#Publicidade/);assert(chamadas[0].caption.includes(bom.link));
  assert.equal(db.prepare('SELECT estado FROM ofertas').get().estado,'publicada');
  const h=await(await api('/ofertas',undefined,false)).text();
  assert(h.includes(bom.titulo));assert(h.includes('href="'+bom.link+'"'));assert(h.includes('data-copiar-oferta='));
  const caminho='/r/indicacao-produto?oferta='+oferta.id;
  const indica=await api(caminho,undefined,false);assert.equal(indica.status,302);
  assert.equal(indica.headers.get('Location'),'/ofertas?oferta='+oferta.id);
  assert.match(await(await api(indica.headers.get('Location'),undefined,false)).text(),/Oferta indicada/);
  assert.equal((await api('/api/catalogo/clique',{id:oferta.id},false)).status,204);
  assert.equal((await api('/api/divulgacao',undefined,false)).status,401);
  const painel=await(await api('/api/divulgacao')).json();
  assert.equal(painel.indicacoes,1);assert.equal(painel.cliquesProduto.total,1);assert.equal(painel.materiais[0].id,oferta.id);
  assert.equal(painel.campanhas.length,10);
  // Mesmo produto da fila alimenta o gerador de kit, sem copiar dados ou links internos.
  const html=await(await api('/divulgacao',undefined,false)).text();
  assert.equal(html,readFileSync('public/divulgacao.html','utf8'));
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const g={save(){},restore(){},scale(){},fillRect(){},fillText(){},measureText(s){return {width:s.length*25}}};
  const el={};const document={getElementById:id=>el[id]??={},createElement:tag=>tag==='canvas'?{getContext:()=>g,toDataURL:()=> 'data:image/png;base64,ZmFrZQ=='}:{}};
  const ctx=vm.createContext({document,URL,location:{origin:base}});
  vm.runInContext(script,ctx);
  const kit=ctx.criarKitOffline(painel.materiais[0]);
  assert.equal(kit.id,oferta.id);assert.equal(kit.quadros.length,3);assert(kit.legenda.includes(caminho));assert.match(kit.roteiro,/Publicidade/);
  db.prepare('UPDATE ofertas SET validade=? WHERE id=?').run(now-1,oferta.id);
  const exp=await(await api('/ofertas?oferta='+oferta.id,undefined,false)).text();
  assert.match(exp,/não está mais disponível/);assert(!exp.includes(bom.titulo));
  assert.equal((await api('/api/catalogo/clique',{id:oferta.id},false)).status,404);
  const final=await(await api('/api/divulgacao')).json();
  assert.equal(final.materiais.length,0);assert.equal(final.cliquesProduto.total,1);assert.equal(final.indicacoes,1);
  assert.equal(chamadas.length,1);
  assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,1);
 }finally{globalThis.fetch=original;db.close()}
});
