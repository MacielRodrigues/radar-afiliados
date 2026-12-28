import {linkOfertaPermitido,lerJsonLimitado,respostaEntrada} from './seguranca.js';
import {existeLinkEquivalente,produtoIdML,existeProduto,rascunhoComProduto} from './preparacao.js';

const MIN=60000,DIA=86400000;
const texto=(v,max,obrigatorio=false)=>{
 if(typeof v!=='string'||v.length>max||/[\r\n\u0000-\u001f]/.test(v)|| (obrigatorio&&!v.trim()))throw Error('Confira os campos da mensagem.');
 return v.trim();
};
export function fotoPermitida(v){
 if(typeof v!=='string'||v.length>500)return null;
 try{
  const u=new URL(v);
  if(u.protocol==='https:'&&u.hostname==='http2.mlstatic.com'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/D_[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(u.pathname))return u.href;
 }catch{}
 return null;
}
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export function validarRascunho(b){
 const titulo=texto(b.titulo,160,true),chamada=texto(b.chamada||'',80,true),
 preco=texto(b.preco,50,true),anterior=texto(b.anterior||'',50),
 detalhes=texto(b.detalhes||'',140),desconto=texto(b.desconto||'',50);
 const link=linkOfertaPermitido(b.link,true);
 if(!link||new URL(link).hostname!=='meli.la')throw Error('Use um link curto oficial de afiliado Mercado Livre.');
 const foto=b.foto?fotoPermitida(b.foto):'';
 if(b.foto&&!foto)throw Error('Use a URL HTTPS da imagem oficial no CDN http2.mlstatic.com.');
 const horario=texto(b.horario||'',40),validade=texto(b.validade||'',40);
 const produtoId=produtoIdML(b.produtoId,link);
 return {titulo,chamada,preco,anterior,desconto,detalhes,link,foto,...(produtoId?{produtoId}:{}),conferida:b.conferida===true&&!!foto,horario,validade};
}
export function legenda(d,html=false){
 const fmt=html?esc:s=>s;
 return ['#Publicidade',fmt(d.chamada),fmt(d.titulo),
  d.anterior?(html?'<s>'+fmt(d.anterior)+'</s>':d.anterior):'',
  html?'<b>'+fmt(d.preco)+'</b>':d.preco,fmt(d.desconto),fmt(d.detalhes),
  '🛒 Aproveite: '+fmt(d.link),'Preço e disponibilidade sujeitos a alteração.'].filter(Boolean).join('\n\n');
}
export function envioFoto(item){
 const d=validarRascunho(JSON.parse(item.publicacao_json));
 if(!d.conferida||d.link!==item.link||d.titulo!==item.titulo||legenda(d).length>1024)throw Error('Revise a foto e mensagem.');
 return {metodo:'sendPhoto',dados:{photo:d.foto,caption:legenda(d,true),parse_mode:'HTML'}};
}
const conflito=msg=>Object.assign(Error(msg),{status:409});
const chaveLink=link=>link.replace(/\/$/,'');
export class Rascunhos {
 constructor(storage){
  this.storage=storage;this.sql=storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS rascunhos_oferta(id TEXT PRIMARY KEY, revisao TEXT NOT NULL, link TEXT UNIQUE NOT NULL, dados TEXT NOT NULL, atualizado INTEGER NOT NULL)');
  if(!this.sql.exec('PRAGMA table_info(rascunhos_oferta)').toArray().some(c=>c.name==='produto_id'))this.sql.exec('ALTER TABLE rascunhos_oferta ADD COLUMN produto_id TEXT');
  this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS rascunhos_produto_id ON rascunhos_oferta(produto_id) WHERE produto_id IS NOT NULL');
 }
 listar(){
  return this.sql.exec('SELECT id,revisao,dados,atualizado FROM rascunhos_oferta ORDER BY atualizado DESC,id').toArray().map(r=>({id:r.id,revisao:r.revisao,atualizado:r.atualizado,...JSON.parse(r.dados)}));
 }
 salvar(itens){
  if(!Array.isArray(itens)||itens.length<1||itens.length>20)throw Error('Informe de 1 a 20 rascunhos.');
  return this.storage.transactionSync(()=>{
   const count=this.sql.exec('SELECT count(*) n FROM rascunhos_oferta').toArray()[0].n;
   if(count+itens.filter(x=>!x.id).length>100)throw Error('Limite de 100 rascunhos.');
   for(const x of itens){
    const d=validarRascunho(x),link=chaveLink(d.link),rev=crypto.randomUUID();
    if(existeLinkEquivalente(this.sql,d.link)||existeProduto(this.sql,d.produtoId))throw conflito('Link ou produto já existente na fila ou histórico.');
    if(rascunhoComProduto(this.sql,d.produtoId,x.id??null))throw conflito('Produto duplicado nos rascunhos.');
    const igual=this.sql.exec('SELECT id FROM rascunhos_oferta WHERE link=?',link).toArray()[0];
    if(igual&&igual.id!==x.id)throw conflito('Link duplicado nos rascunhos.');
    if(x.id){
     const r=this.sql.exec('UPDATE rascunhos_oferta SET revisao=?,link=?,dados=?,atualizado=?,produto_id=? WHERE id=? AND revisao=? RETURNING id',rev,link,JSON.stringify(d),Date.now(),d.produtoId??null,String(x.id),String(x.revisao||'')).toArray();
     if(!r.length)throw conflito('Rascunho atualizado por outra sessão. Recarregue.');
    }else{
     this.sql.exec('INSERT INTO rascunhos_oferta(id,revisao,link,dados,atualizado,produto_id) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),rev,link,JSON.stringify(d),Date.now(),d.produtoId??null);
    }
   }
  });
 }
 aprovar(itens,modo,ativo,agora=Date.now()){
  if(modo!==(ativo?'real':'teste'))throw conflito('O modo mudou. Consulte novamente.');
  if(!Array.isArray(itens)||!itens.length||itens.length>20||new Set(itens.map(x=>x.id)).size!==itens.length)throw Error('Selecione de 1 a 20 rascunhos distintos.');
  return this.storage.transactionSync(()=>{
   const horarios=[];
   for(const x of itens){
    const r=this.sql.exec('SELECT dados FROM rascunhos_oferta WHERE id=? AND revisao=?',String(x.id),String(x.revisao)).toArray()[0];
    if(!r)throw conflito('Rascunho alterado ou já aprovado. Atualize a lista.');
    const d=validarRascunho(JSON.parse(r.dados)),h=Date.parse(d.horario),v=Date.parse(d.validade);
    envioFoto({publicacao_json:JSON.stringify(d),titulo:d.titulo,link:d.link});
    if(!Number.isFinite(h)||!Number.isFinite(v)||h<agora||v<=h||v>agora+7*DIA)throw Error('Revise as datas e validade futura (até 7 dias).');
    if(existeLinkEquivalente(this.sql,d.link)||existeProduto(this.sql,d.produtoId))throw conflito('Link ou produto já existente na fila ou histórico.');
    if(horarios.some(t=>Math.abs(t-h)<15*MIN)||this.sql.exec("SELECT id FROM ofertas WHERE estado='agendada' AND abs(horario-?)<? LIMIT 1",h,15*MIN).toArray().length)throw conflito('Há ofertas com menos de 15 minutos de intervalo.');
    horarios.push(h);
    this.sql.exec('INSERT INTO ofertas(titulo,link,horario,validade,atualizado,real_envio,publicacao_json,produto_id) VALUES(?,?,?,?,?,?,?,?)',d.titulo,d.link,h,v,agora,+ativo,JSON.stringify(d),d.produtoId??null);
    this.sql.exec('DELETE FROM rascunhos_oferta WHERE id=? AND revisao=?',String(x.id),String(x.revisao));
   }
   return horarios.length;
  });
 }
 async responder(req,ativo){
  let b;
  if(req.method==='POST'){try{b=await lerJsonLimitado(req,65536);}catch(e){return respostaEntrada(e);}}
  else if(req.method!=='GET')return new Response(null,{status:405});
  try{
   let agendadas=0;
   if(b){
    if(b.acao==='salvar')this.salvar(b.itens);
    else if(b.acao==='excluir'){
     const r=this.sql.exec('DELETE FROM rascunhos_oferta WHERE id=? AND revisao=? RETURNING id',String(b.id),String(b.revisao)).toArray();
     if(!r.length)throw conflito('Rascunho alterado ou inexistente.');
    } else if(b.acao==='aprovar'&&b.confirmado===true)agendadas=this.aprovar(b.itens,b.modo,ativo);
    else throw Error('Ação inválida.');
   }
   return Response.json({ativo,agendadas,rascunhos:this.listar()},{headers:{'Cache-Control':'no-store'}});
  }catch(e){return new Response(e.status===409?e.message:'Não foi possível concluir. Confira os campos, foto oficial, datas e seleção.',{status:e.status===409?409:400});}
 }
}
