import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker,{Fila} from './worker.js';
import {dataBrasilia} from './monitor.js';
const base='https://radar-afiliados.rmaciel277.workers.dev',previa='https://preview.invalid',hoje=dataBrasilia(Date.now()),mes=hoje.slice(0,7);
function ambiente(){
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...p){const rows=db.prepare(q).all(...p);return {toArray:()=>rows}}};
 const storage={sql,transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={RADAR_ADMIN:'teste-ficticio',PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
 const fila=new Fila({storage},env);env.FILA={idFromName:x=>x,get:()=>fila};
 const req=(path='/api/financeiro',body=null,auth=true,origin=base,method=body?'POST':'GET')=>worker.fetch(new Request(origin+path,{method,headers:auth?{Authorization:'Bearer teste-ficticio','Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined}),env);
 return {db,storage,env,fila,req};
}
const reg=(extra={})=>({acao:'registrar',confirmado:true,plataforma:'mercadolivre',referencia:'linha-ficticia-001',produto:'Fone fictício',dataVenda:hoje,estado:'pendente',comissaoCentavos:1250,vendaCentavos:10000,dataPagamento:null,...extra});
const corrigir=(r,extra={})=>({...reg({plataforma:r.plataforma,referencia:r.referencia,produto:r.produto,dataVenda:r.dataVenda,estado:r.estado,comissaoCentavos:r.comissaoCentavos,vendaCentavos:r.vendaCentavos,dataPagamento:r.dataPagamento}),acao:'corrigir',id:r.id,revisao:r.revisao,motivo:'Conferência fictícia',...extra});
test('painel inicia zerado, autenticação, MFA, escopo não fornecido pelo cliente',async()=>{
 const {db,env,req}=ambiente();
 assert.equal((await req('/api/financeiro',null,false)).status,401);
 assert.equal((await req('/api/financeiro',reg(),false)).status,401);
 assert.equal((await req('/financeiro-interno?escopo=real')).status,404);
 assert.equal((await req('/api/financeiro',null,true,base,'DELETE')).status,405);
 env.RADAR_MFA_REQUIRED='true';assert.equal((await req()).status,503);delete env.RADAR_MFA_REQUIRED;
 const r=await req('/api/financeiro?mes=todos');assert.equal(r.status,200);
 assert.match(r.headers.get('Cache-Control'),/no-store/);
 const p=await r.json();assert.equal(p.registros,0);assert.equal(p.escopo,'real');assert.equal(p.totais.paga.centavos,0);
 const t=await(await req('/api/financeiro?escopo=real',reg({escopo:'real'}),true,previa)).json();
 assert(t.registro.id);
 assert.equal((await(await req('/api/financeiro?mes=todos')).json()).registros,0);
 assert.equal((await(await req('/api/financeiro?mes=todos',null,true,previa)).json()).registros,1);
 assert.equal((await req('/api/financeiro?registro='+t.registro.id)).status,404);
 assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,0);db.close();
});
test('comissão progride uma única vez, correção auditável, sem duplicar valores ou histórico',async()=>{
 const {db,req,storage,env}=ambiente();
 let rede=0;const antigo=globalThis.fetch;globalThis.fetch=async()=>{rede++;throw Error('Rede proibida')};
 try{
  let r=await req('/api/financeiro',reg());assert.equal(r.status,200);const original=(await r.json()).registro;
  assert.equal(original.referencia,'LINHA-FICTICIA-001');assert.equal((await req('/api/financeiro',reg({referencia:'LINHA-FICTICIA-001'}))).status,409);
  let p=await(await req('/api/financeiro?mes='+mes)).json();assert.equal(p.totais.pendente.centavos,1250);assert.equal(p.vendasCentavos,10000);assert.equal(p.registros,1);
  r=await req('/api/financeiro',corrigir(original,{estado:'aprovada',comissaoCentavos:1100}));assert.equal(r.status,200);const aprovada=(await r.json()).registro;
  assert.equal((await req('/api/financeiro',corrigir(original,{estado:'paga'}))).status,409);
  r=await req('/api/financeiro',corrigir(aprovada,{estado:'paga',dataPagamento:hoje}));assert.equal(r.status,200);const paga=(await r.json()).registro;
  p=await(await req('/api/financeiro?mes=todos')).json();assert.equal(p.totais.pendente.centavos,0);assert.equal(p.totais.aprovada.centavos,0);assert.equal(p.totais.paga.centavos,1100);assert.equal(p.registros,1);
  assert.equal((await req('/api/financeiro',corrigir(paga,{referencia:'OUTRA'}))).status,409);
  assert.equal((await req('/api/financeiro',corrigir(paga,{estado:'estornada',motivo:''}))).status,400);
  r=await req('/api/financeiro',corrigir(paga,{estado:'estornada',motivo:'Estorno fictício'}));assert.equal(r.status,200);
  p=await(await req('/api/financeiro?mes=todos')).json();assert.equal(p.totais.paga.centavos,0);assert.equal(p.totais.estornada.centavos,1100);assert.equal(p.vendasInformadas,0);
  const h=await(await req('/api/financeiro?registro='+paga.id)).json();assert.equal(h.eventos.length,4);assert.equal(h.eventos[0].anterior.estado,'paga');assert.equal(h.eventos[0].novo.estado,'estornada');
  new Fila({storage},env);assert.equal(db.prepare('SELECT count(*) n FROM financeiro_registros').get().n,1);assert.equal(db.prepare('SELECT count(*) n FROM financeiro_historico').get().n,4);
  assert.equal(rede,0);assert.equal(env.PUBLICAR,'false');
 }finally{globalThis.fetch=antigo;db.close()}
});
test('validação de valores, datas, filtros e somas inteiras sem confundir plataformas',async()=>{
 const {db,req}=ambiente();
 for(const ex of [{confirmado:false},{comissaoCentavos:-1},{comissaoCentavos:1.1},{comissaoCentavos:'1250'},{dataVenda:'2026-02-30'},{estado:'desconhecida'},{referencia:'<script>'},{dataPagamento:hoje},{vendaCentavos:-5}]){
  assert.equal((await req('/api/financeiro',reg(ex))).status,400);
 }
 assert.equal((await req('/api/financeiro?mes=2026-13')).status,400);
 assert.equal((await req('/api/financeiro?pagina=-1')).status,400);
 assert.equal((await req('/api/financeiro',reg({comissaoCentavos:1,vendaCentavos:null}))).status,200);
 assert.equal((await req('/api/financeiro',reg({plataforma:'shopee',comissaoCentavos:2,vendaCentavos:null}))).status,200);
 assert.equal((await req('/api/financeiro',reg({referencia:'antigo-01',dataVenda:'2020-01-01',estado:'paga',comissaoCentavos:3}))).status,200);
 const atual=await(await req('/api/financeiro?mes='+mes)).json(),todos=await(await req('/api/financeiro?mes=todos')).json();
 assert.equal(atual.registros,2);assert.equal(atual.totais.pendente.centavos,3);assert.equal(atual.vendasInformadas,0);
 assert.equal(todos.registros,3);assert.equal(todos.totais.paga.centavos,3);assert.equal(todos.porPlataforma.length,2);
 db.close();
});
test('formato monetário no navegador evita imprecisão decimal; HTML sincronizado e sem dados pré-carregados',async()=>{
 const {db,req}=ambiente();
 const html=await(await req('/divulgacao',null,false)).text();
 assert.equal(html,readFileSync('public/divulgacao.html','utf8'));assert.match(html,/Financeiro · comissões/);assert.match(html,/registros fictícios|Registros manuais/);
 const elem={},document={getElementById:id=>elem[id]??={},createElement:()=>({})};
 const ctx=vm.createContext({document,URL,Intl});vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
 assert.equal(ctx.centavosFin('0,01'),1);assert.equal(ctx.centavosFin('12.50'),1250);assert.equal(ctx.centavosFin('',true),null);
 assert.throws(()=>ctx.centavosFin('1.000,00'));assert.throws(()=>ctx.centavosFin('-2'));
 db.close();
});
test('renderização simulada: mostra totais separados, histórico e limpa registros quando troca a chave',async()=>{
 const {db,req}=ambiente();
 await req('/api/financeiro',reg({estado:'paga',dataPagamento:hoje}));
 const dados=await(await req('/api/financeiro?mes=todos')).json();
 const script=readFileSync('public/divulgacao.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 const elems={};function node(){return {value:'',textContent:'',children:[],replaceChildren(...x){this.children=x},append(...x){this.children.push(...x)}}}
 const document={getElementById:id=>elems[id]??=node(),createElement:()=>node()};
 const ctx=vm.createContext({document,URL,Intl});vm.runInContext(script,ctx);
 ctx.renderFinanceiro(dados);assert.equal(elems.finDados.hidden,false);assert.equal(elems.finTotais.children.length,6);
 const pago=elems.finTotais.children[2];assert.match(pago.children[0].textContent,/Pagas/);assert.match(pago.children[1].textContent,/12,50/);
 assert.match(elems.finLista.children[0].children[0].textContent,/Fone fictício/);
 ctx.limparFinanceiro();assert.equal(elems.finDados.hidden,true);assert.equal(elems.finLista.children.length,0);assert.equal(elems.finTotais.children.length,0);
 db.close();
});
