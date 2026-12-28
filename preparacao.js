// Preparação assistida a partir de links gerados pelo operador no portal oficial.
// Não acessa marketplaces, não gera nem verifica atribuição de afiliado e não publica.
import {linkOfertaPermitido} from './seguranca.js';
import {selecionarOfertas} from './selecao.js';
import {reposicao,META_24H} from './reposicao.js';
const DIA=86400000,MIN=60000,INTERVALO=30;
export function chaveLink(link){
 const u=new URL(link);
 if(['meli.la','s.shopee.com.br','shope.ee'].includes(u.hostname))return u.href.replace(/\/$/,'');
 return u.href;
}
export function existeLinkEquivalente(sql,link){
 const chave=chaveLink(link);
 const curto=['meli.la','s.shopee.com.br','shope.ee'].includes(new URL(link).hostname);
 return sql.exec('SELECT id FROM ofertas WHERE link IN (?,?) LIMIT 1',chave,curto?chave+'/':chave).toArray().length>0;
}
// ID informado pelo operador; link curto não permite verificá-lo sem consultar a loja.
export function produtoIdML(valor,link){
 if(valor===undefined||valor===null||valor==='')return null;
 if(typeof valor!=='string'||!/^MLB\d{5,20}$/i.test(valor))throw Error('Identidade inválida');
 const u=new URL(link),id=valor.toUpperCase();
 if(u.hostname==='meli.la')return id;
 if(!['mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br'].includes(u.hostname))throw Error('Identidade inválida');
 const extraido=u.pathname.match(/^\/MLB-(\d{5,20})(?:-|\/|$)/i)||u.pathname.match(/\/p\/MLB(\d{5,20})\/?$/i);
 if(!extraido||'MLB'+extraido[1]!==id)throw Error('Identidade incompatível');
 return id;
}
export function existeProduto(sql,id){
 return !!id&&sql.exec('SELECT id FROM ofertas WHERE produto_id=? LIMIT 1',id).toArray().length>0;
}
export function rascunhoComProduto(sql,id,excluir=null){
 return !!id&&sql.exec('SELECT id FROM rascunhos_oferta WHERE produto_id=? AND (? IS NULL OR id<>?) LIMIT 1',id,excluir,excluir).toArray().length>0;
}
const tituloValido=t=>typeof t==='string'&&t.trim()&&t.trim().length<=240&&!/[\r\n|]/.test(t);
const campos=['preco','precoOriginal','comissao','avaliacao','vendidos','disponivel','verificadoEm'];
export function prepararReposicao(sql,body,agora=Date.now(),ativo=false){
 if(!Array.isArray(body.itens)||body.itens.length<1||body.itens.length>100||
   !Number.isSafeInteger(body.validade)||body.validade<=agora||body.validade>agora+7*DIA)throw Error('Entrada inválida');
 const meta=reposicao(sql,agora,ativo),limite=ativo?meta.faltam:META_24H;
 const rejeitados=Object.create(null),dados=[],manuais=[],vistos=new Set(),ids=new Set();
 const rejeitar=r=>{rejeitados[r]=(rejeitados[r]||0)+1;};
 for(const item of body.itens){
  if(!item||!tituloValido(item.titulo)){rejeitar('titulo_invalido');continue;}
  const link=linkOfertaPermitido(item.link,true);
  if(!link||new URL(link).hostname!=='meli.la'){rejeitar('link_invalido');continue;}
  const chave=chaveLink(link);
  if(vistos.has(chave)||existeLinkEquivalente(sql,link)){rejeitar('link_duplicado');continue;}
  let id=null;
  if(item.id!==undefined&&item.id!==null&&item.id!==''){
   try{id=produtoIdML(item.id,link);}catch{rejeitar('identidade_invalida');continue;}
   if(existeProduto(sql,id)||rascunhoComProduto(sql,id)){rejeitar('produto_ja_cadastrado');continue;}
   if(ids.has(id)){rejeitar('produto_duplicado_no_lote');continue;}
  }
  const titulo=item.titulo.trim();
  if(campos.some(c=>item[c]!==undefined)){
   // Reutiliza o seletor anterior. Dados do operador não constituem verificação da plataforma.
   if(!id||!campos.every(c=>item[c]!==undefined)){rejeitar('metricas_incompletas');continue;}
   const r=selecionarOfertas([{provedor:'mercadolivre',id,titulo,preco:item.preco,precoOriginal:item.precoOriginal,
       comissao:item.comissao,avaliacao:item.avaliacao,vendidos:item.vendidos,disponivel:item.disponivel,
       verificadoEm:item.verificadoEm,validade:body.validade}],{agora,limit:1});
   const s=r.selecionados[0];
   if(!s){rejeitar(Object.keys(r.rejeitados)[0]||'criterios_minimos');continue;}
   dados.push({titulo,link,id,pontuacao:s.pontuacao,desconto:s.desconto,comissaoEstimada:s.comissaoEstimada,componentes:s.componentes,estado:'classificado_com_dados_informados'});
  }else{
   manuais.push({titulo,link,id,pontuacao:null,estado:'revisao_manual_necessaria'});
  }
  vistos.add(chave);if(id)ids.add(id);
 }
 dados.sort((a,b)=>b.pontuacao-a.pontuacao||a.link.localeCompare(b.link));
 const candidatos=[...dados,...manuais];
 // Só sugere horários que não encostam em outro item agendado; não altera a fila.
 // A janela é limitada a 24h, com espaçamento de 30min entre as recomendações.
 const agendas=sql.exec("SELECT horario FROM ofertas WHERE estado='agendada' AND horario<=? ORDER BY horario LIMIT 201",agora+DIA).toArray();
 const fim=Math.min(body.validade,agora+DIA);
 let inicio=null,quantidade=0;
 if(agendas.length<=200){
   const primeiro=Math.ceil((agora+2*MIN)/(15*MIN))*15*MIN;
   const existentes=agendas.map(x=>Math.max(agora,x.horario));
   for(let n=Math.min(limite,candidatos.length);n>0&&inicio===null;n--){
    for(let t=primeiro;t+(n-1)*INTERVALO*MIN<fim;t+=15*MIN){
     if(Array.from({length:n},(_,i)=>t+i*INTERVALO*MIN).every(h=>existentes.every(e=>Math.abs(h-e)>=15*MIN))){
       inicio=t;quantidade=n;break;
     }
    }
   }
 }
 return {modo:'previa',publicacao:false,recebidos:body.itens.length,classificados:dados.length,revisaoManual:manuais.length,
  rejeitados,limiteSugerido:limite,sugeridos:candidatos.slice(0,quantidade),
  agendamento:inicio===null?null:{inicio,intervalo:INTERVALO,validade:body.validade},
  aviso:'Links e métricas informados pelo operador. Comissão estimada é preço × taxa, não previsão de vendas. Não confirmamos destino, comissão, preço ou estoque; revise antes de agendar.'};
}
