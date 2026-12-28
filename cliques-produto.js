import {catalogo} from './catalogo-publico.js';
import {dataBrasilia} from './monitor.js';

// Somente evento agregado de clique: o link oficial continua direto para a loja.
export const scriptCliques=()=>new Response(`document.addEventListener('click',function(e){
 const copiar=e.target.closest?.('button[data-copiar-oferta]');
 if(copiar&&e.isTrusted){
  const url=copiar.dataset.copiarOferta;
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(url).then(()=>{copiar.textContent='Copiado!';}).catch(()=>prompt('Copie o link da oferta:',url));
  else prompt('Copie o link da oferta:',url);
  return;
 }
 const a=e.target.closest?.('a[data-oferta-id]');
 if(!a||!e.isTrusted)return;
 const id=Number(a.dataset.ofertaId);
 if(!Number.isSafeInteger(id)||id<1)return;
 fetch('/api/catalogo/clique',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
 headers:{'Content-Type':'application/json'},body:JSON.stringify({id}),keepalive:true}).catch(()=>{});
});`,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store'}});
const diaAnterior=(dia,n)=>new Date(Date.parse(dia+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
export class CliquesProduto{
 constructor(sql){
  this.sql=sql;
  sql.exec('CREATE TABLE IF NOT EXISTS catalogo_cliques_produto(oferta_id INTEGER NOT NULL,dia TEXT NOT NULL,total INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(oferta_id,dia))');
  sql.exec('CREATE INDEX IF NOT EXISTS catalogo_cliques_dia ON catalogo_cliques_produto(dia)');
 }
 limpar(agora=Date.now()){
  const dia=dataBrasilia(agora);if(this.ultimaLimpeza===dia)return;
  this.sql.exec('DELETE FROM catalogo_cliques_produto WHERE dia<?',diaAnterior(dia,90));
  this.ultimaLimpeza=dia;
 }
 registrar(id,agora=Date.now()){
  if(!Number.isSafeInteger(id)||id<1||!catalogo(this.sql,agora).some(p=>p.id===id))return false;
  this.sql.exec('INSERT INTO catalogo_cliques_produto(oferta_id,dia,total) VALUES(?,?,1) ON CONFLICT(oferta_id,dia) DO UPDATE SET total=total+1',id,dataBrasilia(agora));
  this.limpar(agora);return true;
 }
 painel(agora=Date.now()){
  const hoje=dataBrasilia(agora),inicio=diaAnterior(hoje,6);
  const total=this.sql.exec('SELECT coalesce(sum(total),0) AS n FROM catalogo_cliques_produto WHERE dia BETWEEN ? AND ?',inicio,hoje).toArray()[0].n;
  const produtos=this.sql.exec(`SELECT o.titulo, sum(c.total) AS cliques FROM catalogo_cliques_produto c
   JOIN ofertas o ON o.id=c.oferta_id WHERE c.dia BETWEEN ? AND ? GROUP BY c.oferta_id,o.titulo
   ORDER BY cliques DESC,c.oferta_id ASC LIMIT 10`,inicio,hoje).toArray();
  return {inicio,hoje,total,produtos};
 }
}
