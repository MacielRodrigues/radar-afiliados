import {dataBrasilia} from './monitor.js';
import {lerJsonLimitado,respostaEntrada} from './seguranca.js';

export const ESTADOS_FIN=['pendente','aprovada','paga','recusada','estornada','anulada'];
const PLATAFORMAS=['mercadolivre','shopee','tiktokshop','outro'];
const LIMITE=50,MAX_CENTAVOS=100000000;
const valido=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const texto=(v,max,min=0)=>{
 if(typeof v!=='string'||v.trim().length<min||v.trim().length>max||/[\u0000-\u001f\u007f]/.test(v))throw Error('Confira os campos.');
 return v.trim();
};
const dataValida=(v,hoje)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='2000-01-01'&&v<=hoje&&
 Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const conflito=msg=>Object.assign(Error(msg),{status:409});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const json=v=>Response.json(v,{headers:{'Cache-Control':'no-store, max-age=0'}});
const proj=r=>({id:r.id,revisao:r.revisao,plataforma:r.plataforma,referencia:r.referencia,produto:r.produto,dataVenda:r.data_venda,
 estado:r.estado,comissaoCentavos:r.comissao_centavos,vendaCentavos:r.venda_centavos,dataPagamento:r.data_pagamento,atualizado:r.atualizado});
function validar(b,agora){
 if(!PLATAFORMAS.includes(b.plataforma)||!ESTADOS_FIN.includes(b.estado))throw Error('Plataforma ou situação inválida.');
 const referencia=texto(b.referencia,100,1).toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9_.:-]{0,99}$/.test(referencia))throw Error('Referência inválida.');
 const produto=texto(b.produto??'',160);
 const hoje=dataBrasilia(agora);
 if(!dataValida(b.dataVenda,hoje)||!valido(b.comissaoCentavos,0,MAX_CENTAVOS)||
    !(b.vendaCentavos==null||valido(b.vendaCentavos,0,MAX_CENTAVOS)))throw Error('Datas ou valores inválidos.');
 const pagamento=b.dataPagamento??null;
 if(pagamento!==null&&(!['paga','estornada'].includes(b.estado)||!dataValida(pagamento,hoje)||pagamento<b.dataVenda))throw Error('Data de pagamento inválida.');
 return {plataforma:b.plataforma,referencia,produto,dataVenda:b.dataVenda,estado:b.estado,comissaoCentavos:b.comissaoCentavos,
  vendaCentavos:b.vendaCentavos??null,dataPagamento:pagamento};
}

export class Financeiro {
 constructor(storage){
  this.storage=storage;this.sql=storage.sql;
  this.sql.exec(`CREATE TABLE IF NOT EXISTS financeiro_registros(
    id TEXT PRIMARY KEY,escopo TEXT NOT NULL,revisao TEXT NOT NULL,plataforma TEXT NOT NULL,referencia TEXT NOT NULL,
    produto TEXT NOT NULL,data_venda TEXT NOT NULL,estado TEXT NOT NULL,comissao_centavos INTEGER NOT NULL,
    venda_centavos INTEGER,data_pagamento TEXT,criado INTEGER NOT NULL,atualizado INTEGER NOT NULL,
    UNIQUE(escopo,plataforma,referencia))`);
  this.sql.exec('CREATE INDEX IF NOT EXISTS financeiro_periodo ON financeiro_registros(escopo,data_venda)');
  this.sql.exec(`CREATE TABLE IF NOT EXISTS financeiro_historico(
    seq INTEGER PRIMARY KEY,registro TEXT NOT NULL,escopo TEXT NOT NULL,acao TEXT NOT NULL,
    anterior TEXT,novo TEXT NOT NULL,motivo TEXT NOT NULL,atualizado INTEGER NOT NULL)`);
  this.sql.exec('CREATE INDEX IF NOT EXISTS financeiro_hist_registro ON financeiro_historico(escopo,registro,seq)');
 }
 painel(escopo,mes,pagina){
  const filtro="escopo=? AND (?='todos' OR substr(data_venda,1,7)=?)",args=[escopo,mes,mes];
  const agrupado=this.sql.exec(`SELECT plataforma,estado,count(*) AS registros,sum(comissao_centavos) AS totalCentavos,
    coalesce(sum(venda_centavos),0) AS vendasCentavos,count(venda_centavos) AS vendasInformadas
    FROM financeiro_registros WHERE ${filtro} GROUP BY plataforma,estado`,...args).toArray();
  const totais=Object.fromEntries(ESTADOS_FIN.map(e=>[e,{registros:0,centavos:0}]));
  const porPlataforma=PLATAFORMAS.map(plataforma=>({plataforma,registros:0,pendente:0,aprovada:0,paga:0,recusada:0,estornada:0,anulada:0}));
  let registros=0,vendasCentavos=0,vendasInformadas=0;
  for(const x of agrupado){
   const t=totais[x.estado],p=porPlataforma.find(p=>p.plataforma===x.plataforma);
   t.registros+=x.registros;t.centavos+=x.totalCentavos;registros+=x.registros;
   p.registros+=x.registros;p[x.estado]+=x.totalCentavos;
   if(['pendente','aprovada','paga'].includes(x.estado)){vendasCentavos+=x.vendasCentavos;vendasInformadas+=x.vendasInformadas}
  }
  const paginas=Math.max(1,Math.ceil(registros/LIMITE)),pag=Math.min(pagina,paginas);
  const itens=this.sql.exec(`SELECT * FROM financeiro_registros WHERE ${filtro} ORDER BY data_venda DESC,atualizado DESC,id LIMIT ? OFFSET ?`,...args,LIMITE,(pag-1)*LIMITE).toArray().map(proj);
  return {escopo,mes,pagina:pag,paginas,registros,totais,porPlataforma:porPlataforma.filter(p=>p.registros),vendasCentavos,vendasInformadas,itens,
   origem:'registro_manual_relatorio',aviso:'Valores informados manualmente, não verificados pelo marketplace. Período pela data da venda; não representa fluxo de caixa.'};
 }
 historico(escopo,id){
  if(!uuid(id))throw Error('Registro inválido.');
  if(!this.sql.exec('SELECT id FROM financeiro_registros WHERE escopo=? AND id=?',escopo,id).toArray().length)return new Response(null,{status:404});
  const eventos=this.sql.exec('SELECT acao,anterior,novo,motivo,atualizado FROM financeiro_historico WHERE escopo=? AND registro=? ORDER BY seq DESC LIMIT 50',escopo,id).toArray()
   .map(e=>({...e,anterior:e.anterior?JSON.parse(e.anterior):null,novo:JSON.parse(e.novo)}));
  return json({eventos});
 }
 salvar(escopo,b,agora=Date.now()){
  if(b.confirmado!==true||!['registrar','corrigir'].includes(b.acao))throw Error('Confirmação necessária.');
  const d=validar(b,agora),rev=crypto.randomUUID();
  return this.storage.transactionSync(()=>{
   let anterior=null,id;
   if(b.acao==='registrar'){
    id=crypto.randomUUID();
    if(this.sql.exec('SELECT id FROM financeiro_registros WHERE escopo=? AND plataforma=? AND referencia=?',escopo,d.plataforma,d.referencia).toArray().length)throw conflito('Referência já registrada nesta plataforma. Atualize o registro existente.');
    this.sql.exec('INSERT INTO financeiro_registros VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,escopo,rev,d.plataforma,d.referencia,d.produto,d.dataVenda,d.estado,d.comissaoCentavos,d.vendaCentavos,d.dataPagamento,agora,agora);
   }else{
    if(!uuid(b.id)||!uuid(b.revisao))throw Error('Registro inválido.');
    const r=this.sql.exec('SELECT * FROM financeiro_registros WHERE escopo=? AND id=? AND revisao=?',escopo,b.id,b.revisao).toArray()[0];
    if(!r)throw conflito('Registro mudou ou não existe. Consulte novamente.');
    anterior=proj(r);id=r.id;
    if(d.plataforma!==r.plataforma||d.referencia!==r.referencia)throw conflito('Plataforma e referência são fixas. Anule a entrada incorreta e registre outra.');
    texto(b.motivo,120,3);
    this.sql.exec(`UPDATE financeiro_registros SET revisao=?,produto=?,data_venda=?,estado=?,comissao_centavos=?,venda_centavos=?,data_pagamento=?,atualizado=?
      WHERE escopo=? AND id=? AND revisao=?`,rev,d.produto,d.dataVenda,d.estado,d.comissaoCentavos,d.vendaCentavos,d.dataPagamento,agora,escopo,id,b.revisao);
   }
   const novo=proj(this.sql.exec('SELECT * FROM financeiro_registros WHERE escopo=? AND id=?',escopo,id).toArray()[0]);
   this.sql.exec('INSERT INTO financeiro_historico(registro,escopo,acao,anterior,novo,motivo,atualizado) VALUES(?,?,?,?,?,?,?)',
    id,escopo,b.acao,anterior?JSON.stringify(anterior):null,JSON.stringify(novo),anterior?texto(b.motivo,120,3):'Registro manual de relatório',agora);
   return novo;
  });
 }
 async responder(req){
  const u=new URL(req.url),escopo=u.searchParams.get('escopo');
  if(!['real','teste'].includes(escopo))return new Response(null,{status:400});
  if(req.method==='GET'){
   try{
    const id=u.searchParams.get('registro');if(id!==null)return this.historico(escopo,id);
    const mes=u.searchParams.get('mes')||dataBrasilia(Date.now()).slice(0,7),pagina=Number(u.searchParams.get('pagina')||1);
    if(!(mes==='todos'||/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes))||!valido(pagina,1,100000))return new Response('Período inválido.',{status:400});
    return json(this.painel(escopo,mes,pagina));
   }catch{return new Response('Consulta indisponível.',{status:400});}
  }
  if(req.method!=='POST')return new Response(null,{status:405});
  let b;try{b=await lerJsonLimitado(req,8192);}catch(e){return respostaEntrada(e);}
  try{return json({registro:this.salvar(escopo,b)});}
  catch(e){return new Response(e.status===409?e.message:'Não foi possível salvar. Confira referência, valores, datas e confirmação.',{status:e.status===409?409:400});}
 }
}
