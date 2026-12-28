import {validarRascunho} from './rascunhos.js';

const DIA=86400000;
const MAX=50;
export const CATALOGO_CANONICO='https://radar-afiliados.rmaciel277.workers.dev/ofertas';
const escapar=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalizar=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const categorias=[
 ['tecnologia','Tecnologia',/\b(fone|fones|jbl|power bank|powerbank|carregador|bluetooth|celular|notebook|tablet|eletronico|teclado|mouse|smartwatch)\b/],
 ['auto','Automotivo',/\b(veicular|automotivo|automotiva|carro|moto|pneu|palheta|amortecedor)\b/],
 ['ferramentas','Ferramentas',/\b(ferramenta|ferramentas|catraca|soquete|chaves|parafusadeira|furadeira)\b/],
 ['cozinha','Cozinha',/\b(air fryer|fritadeira|panela|liquidificador|cafeteira|cozinha)\b/],
 ['casa','Casa e organização',/\b(organizador|organizadores|gaveta|colmeia|casa|cama|decoracao)\b/],
 ['outros','Outros',/.*/]
];
// Uma categoria conservadora pelo título; produtos ambíguos ficam em Outros.
function categoria(titulo){
  const t=normalizar(titulo);
  if(/\b(suporte veicular|suporte de celular veicular|carregador de bateria automotiva)\b/.test(t))return categorias[1].slice(0,2);
  return categorias.find(c=>c[2].test(t)).slice(0,2);
}
function linkPermitido(valor){
  try{
    const u=new URL(valor);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!/^\/[A-Za-z0-9_-]{2,200}\/?$/.test(u.pathname))return null;
    if(u.hostname==='meli.la')return {link:u.href,loja:'Mercado Livre'};
    if(['s.shopee.com.br','shope.ee'].includes(u.hostname))return {link:u.href,loja:'Shopee'};
  }catch{}
  return null;
}
// Projetar somente os campos públicos revisados de uma publicação com foto válida.
// Ofertas antigas ou metadados inválidos continuam com o link oficial, sem inventar preço/foto.
function detalhesPublicos(x){
  try{
    if(typeof x.publicacao_json!=='string'||x.publicacao_json.length>12000)return {};
    const d=validarRascunho(JSON.parse(x.publicacao_json));
    if(!d.conferida||d.titulo!==x.titulo||d.link!==x.link)return {};
    return {foto:d.foto,preco:d.preco,anterior:d.anterior,desconto:d.desconto,detalhes:d.detalhes};
  }catch{return {};}
}
export function catalogo(sql,agora=Date.now()){
  return sql.exec(`SELECT id,titulo,link,atualizado,validade,publicacao_json FROM ofertas
    WHERE estado='publicada' AND real_envio=1 AND atualizado<=?
    AND ((validade IS NOT NULL AND validade>?) OR (validade IS NULL AND atualizado>?))
    ORDER BY atualizado DESC,id DESC LIMIT ?`,agora,agora,agora-DIA,MAX).toArray()
    .flatMap(x=>{
      const destino=linkPermitido(x.link);
      if(!destino||typeof x.titulo!=='string'||!x.titulo.trim()||x.titulo.length>240)return [];
      const [grupo,categoriaNome]=categoria(x.titulo);
      return [{id:x.id,titulo:x.titulo,...destino,publicado:x.atualizado,validade:x.validade??(x.atualizado+DIA),grupo,categoria:categoriaNome,...detalhesPublicos(x)}];
    });
}
export function filtrosCatalogo(params){
  const q=String(params?.get('q')||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,80);
  const bruto=params?.get('categoria')||'';
  return {q,categoria:categorias.some(c=>c[0]===bruto)?bruto:''};
}
// Identificador de oferta, nunca um endereço ou parâmetro de redirecionamento externo.
export function ofertaSelecionada(params){
  const valor=params?.get('oferta');
  if(typeof valor!=='string'||!/^\d{1,15}$/.test(valor))return null;
  const id=Number(valor);return Number.isSafeInteger(id)&&id>0?id:null;
}
const data=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
function hrefFiltro(grupo,q=''){
  const p=new URLSearchParams();
  if(grupo)p.set('categoria',grupo);
  if(q)p.set('q',q);
  return '/ofertas'+(p.size?'?'+p.toString():'');
}
function card(item,compartilhar=false){
  const h=escapar;
  // Não há consulta de estoque/preço em tempo real; o preço retrata a mensagem publicada.
  const foto=item.foto?`<img src="${h(item.foto)}" alt="${h(item.titulo)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="420" height="420">`:'<div class="placeholder" aria-label="Sem foto publicada">Foto não disponível</div>';
  const preco=item.preco?`<div class="pricing">${item.anterior?`<s>${h(item.anterior)}</s>`:''}<strong>${h(item.preco)}</strong>${item.desconto?`<span class="discount">${h(item.desconto)}</span>`:''}<small>Preço na publicação</small></div>`:'<div class="pricing"><strong class="check">Confira o preço na loja</strong></div>';
  const indicacao=new URL('/r/indicacao-produto',CATALOGO_CANONICO);
  indicacao.searchParams.set('oferta',String(item.id));
  const url=indicacao.href,mensagem='Confira esta oferta no Radar Ofertas Brasil: '+item.titulo+'. Consulte preço e disponibilidade na loja. #Publicidade';
  const compartilharOferta=compartilhar?`<div class="share-offer"><a href="https://wa.me/?text=${h(encodeURIComponent(mensagem+' '+url))}" target="_blank" rel="noopener noreferrer">WhatsApp</a><a href="https://t.me/share/url?url=${h(encodeURIComponent(url))}&amp;text=${h(encodeURIComponent(mensagem))}" target="_blank" rel="noopener noreferrer">Telegram</a><button type="button" data-copiar-oferta="${h(url)}">Copiar link</button></div>`:'';
  return `<article class="offer"><div class="photo">${foto}</div><div class="detail">
    <div class="meta"><span>${h(item.loja)}</span><span>${h(item.categoria)}</span></div>
    <h3>${h(item.titulo)}</h3>${preco}
    ${item.detalhes?`<p class="rating">★ ${h(item.detalhes)}</p>`:''}
    <p class="time">Publicado em ${h(data.format(new Date(item.publicado)))} (Brasília)</p>
    <a class="buy" data-oferta-id="${h(item.id)}" href="${h(item.link)}" target="_blank" rel="sponsored noopener noreferrer">Ver preço e produto <span aria-hidden="true">↗</span></a>${compartilharOferta}</div>
  </article>`;
}
export function paginaCatalogo(itens,method='GET',status=200,opcoes={}){
  const f=opcoes.filtros||{q:'',categoria:''};
  const foco=opcoes.oferta??null;
  const oficial=opcoes.indexavel===true;
  const indexavel=oficial&&status===200&&!f.q&&!f.categoria&&!foco;
  const encontrada=foco?itens.find(i=>i.id===foco):null;
  const filtrados=encontrada?[encontrada]:itens.filter(i=>(!f.categoria||i.grupo===f.categoria)&&(!f.q||normalizar(i.titulo+' '+i.loja+' '+i.categoria).includes(normalizar(f.q))));
  const cards=filtrados.map(i=>card(i,oficial&&status===200)).join('');
  const chips=[['','Todas'],...categorias.map(c=>c.slice(0,2))].map(([id,nome])=>{
    const total=id?itens.filter(i=>i.grupo===id).length:itens.length;
    if(id&&total===0&&f.categoria!==id)return '';
    return `<a class="chip${f.categoria===id?' active':''}" href="${escapar(hrefFiltro(id,f.q))}"${f.categoria===id?' aria-current="page"':''}>${escapar(nome)} <span>${total}</span></a>`;
  }).join('');
  const share='https://wa.me/?text='+encodeURIComponent('Confira as ofertas recentes do Radar Ofertas Brasil: '+CATALOGO_CANONICO);
  const title='Radar Ofertas Brasil | Ofertas recentes';
  const description='Confira produtos e ofertas recentes divulgados pelo Radar Ofertas Brasil. Veja fotos e preços registrados, visite as lojas e acompanhe o Telegram gratuitamente.';
  const body=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${escapar(description)}"><title>${title}</title>
  <link rel="canonical" href="${CATALOGO_CANONICO}"><meta name="robots" content="${indexavel?'index,follow':'noindex,follow'}"><meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:title" content="${title}"><meta property="og:description" content="${escapar(description)}"><meta property="og:url" content="${CATALOGO_CANONICO}">
  <style>
  :root{color-scheme:light;--ink:#192f2a;--muted:#60716a;--green:#087451;--deep:#103e31;--line:#dce5df;--surface:#fff;--bg:#f5f7f5}*{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--bg);font:16px/1.5 system-ui,-apple-system,sans-serif}a{color:var(--deep)}a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #d99e23;outline-offset:3px}.wrap{max-width:1160px;margin:auto;padding:0 24px}.top{background:#fff;border-bottom:1px solid var(--line)}.top .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:15px;padding-bottom:15px}.brand{display:flex;gap:10px;align-items:center;text-decoration:none;font-weight:800;color:var(--deep)}.mark{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:var(--green);color:#fff;font-weight:900}.nav{font-size:14px;font-weight:650;text-decoration:none}.hero{background:linear-gradient(115deg,#103e31,#075d45);color:#fff;margin-top:24px;padding:clamp(24px,5vw,42px);border-radius:20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:22px}.hero h1{font-size:clamp(28px,4vw,42px);line-height:1.14;letter-spacing:-.03em;margin:0 0 10px}.hero p{margin:0;max-width:590px;color:#e5f3e9}.hero-actions{display:flex;flex-wrap:wrap;gap:10px}.join,.share,.buy{display:inline-flex;justify-content:center;align-items:center;gap:8px;font-weight:750;text-decoration:none;border-radius:10px;padding:12px 16px}.join{background:#d6f5b6;color:#183b2b}.share{color:white;border:1px solid #8bb8a2}.filters{margin-top:24px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px}.search{display:flex;gap:8px;align-items:center}.search label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}input{min-width:0;flex:1;padding:11px 13px;border:1px solid #b8cbc1;border-radius:8px;font:inherit;color:var(--ink)}button{border:0;background:var(--deep);color:#fff;border-radius:8px;padding:11px 16px;font:inherit;font-weight:700;cursor:pointer}.chips{margin-top:14px;display:flex;gap:8px;flex-wrap:wrap}.chip{border:1px solid var(--line);border-radius:99px;padding:7px 12px;text-decoration:none;font-size:13px;font-weight:700}.chip span{color:var(--muted);font-weight:500}.chip.active{background:#e5f4eb;border-color:#92c8ac;color:#075d45}.section{margin:27px 0 15px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.section h2{font-size:23px;margin:0;letter-spacing:-.02em}.section p{font-size:14px;color:var(--muted);margin:0}.section a{font-size:13px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}.offer{background:#fff;border:1px solid var(--line);border-radius:16px;display:flex;flex-direction:column;min-width:0;overflow:hidden}.photo{height:210px;background:#fff;display:grid;place-items:center;border-bottom:1px solid #edf0ee;padding:14px}.photo img{max-height:100%;max-width:100%;height:100%;width:100%;object-fit:contain}.placeholder{color:#718078;font-size:13px;background:#f3f6f3;display:grid;place-items:center;text-align:center;width:100%;height:100%;border-radius:8px}.detail{padding:16px;display:flex;flex-direction:column;flex:1}.meta{display:flex;flex-wrap:wrap;gap:7px;color:var(--muted);font-size:12px}.meta span:first-child{color:#44564e;font-weight:700}.meta span+span:before{content:'·';margin-right:7px}.offer h3{font-size:17px;line-height:1.35;margin:9px 0 12px;overflow-wrap:anywhere}.pricing{display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;margin-top:auto}.pricing s{color:#66726b;font-size:13px;width:100%}.pricing strong{color:var(--green);font-size:24px;letter-spacing:-.02em;overflow-wrap:anywhere}.pricing strong.check{font-size:16px}.pricing small{width:100%;color:var(--muted);font-size:11px}.discount{color:#076144;background:#e7f5eb;border-radius:5px;padding:3px 7px;font-size:12px;font-weight:750}.rating{font-size:13px;margin:10px 0 0;color:#715419;overflow-wrap:anywhere}.time{color:var(--muted);font-size:11px;margin:10px 0 14px}.buy{background:var(--green);color:#fff;justify-content:space-between}.empty{background:#fff;padding:30px;text-align:center;border:1px solid var(--line);border-radius:16px}.empty h3{margin:0 0 8px}.empty p{margin:0 0 14px;color:var(--muted)}.empty .join{background:#e4f4e9}.footer{margin-top:27px;padding:18px 0 30px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}.footer p{margin:8px 0}@media(max-width:540px){.wrap{padding:0 14px}.hero{margin-top:14px;border-radius:16px}.hero-actions{width:100%}.hero-actions a{flex:1;min-width:125px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.photo{height:148px;padding:9px}.detail{padding:11px}.offer h3{font-size:14px}.pricing strong{font-size:19px}.buy{font-size:13px;padding:10px;justify-content:center}.time{font-size:10px}.filters{padding:12px}.search button{padding:11px}.meta{font-size:11px}.discount{font-size:11px}.top .nav{font-size:13px}}@media(max-width:340px){.grid{grid-template-columns:1fr}.photo{height:210px}}
  .share-offer{margin-top:10px;display:flex;gap:6px;flex-wrap:wrap}.share-offer a,.share-offer button{flex:1;text-align:center;padding:7px 6px;font:600 12px/1.2 system-ui;border-radius:7px;border:1px solid #dce5df;background:#f3f7f3;color:#134a36;text-decoration:none}.share-offer button{cursor:pointer}.indication{margin:18px 0;background:#e5f4eb;border:1px solid #92c8ac;border-radius:10px;padding:12px 16px;color:#103e31}.indication a{font-weight:700}
  </style></head><body><header class="top"><div class="wrap"><a class="brand" href="/ofertas"><span class="mark" aria-hidden="true">R</span> Radar Ofertas Brasil</a><a class="nav" href="https://radar-brasil-em-foco.blogspot.com/">Rota da Pauta ↗</a></div></header><main class="wrap"><section class="hero"><div><h1>Encontre ofertas em um só lugar</h1><p>Produtos divulgados no nosso canal. Confira os preços e a disponibilidade na loja.</p></div><div class="hero-actions"><a class="join" href="/r/catalogo-telegram">Acompanhar no Telegram ↗</a><a class="share" href="${escapar(share)}" target="_blank" rel="noopener noreferrer">Compartilhar catálogo ↗</a></div></section>
  ${foco&&status===200?`<div class="indication" role="status">${encontrada?'Você recebeu uma indicação de oferta. Confira o produto e o preço na loja.':'A oferta indicada não está mais disponível no catálogo. Veja as ofertas atuais.'} <a href="/ofertas">Ver todas as ofertas</a></div>`:''}
  <section class="filters" aria-label="Filtrar ofertas"><form class="search" method="get" action="/ofertas"><label for="q">Buscar produto</label><input id="q" name="q" type="search" placeholder="Buscar produto, loja ou categoria" value="${escapar(f.q)}" maxlength="80">${f.categoria?`<input type="hidden" name="categoria" value="${escapar(f.categoria)}">`:''}<button type="submit">Buscar</button></form><nav class="chips" aria-label="Categorias">${chips}</nav></section>
  <div class="section"><h2>${encontrada?'Oferta indicada':'Ofertas recentes'}</h2><p>${status===200?filtrados.length+' '+(filtrados.length===1?'produto':'produtos'):''}</p>${f.q||f.categoria?'<a href="/ofertas">Limpar filtros</a>':''}</div>
  ${cards?'<section class="grid" aria-label="Produtos">'+cards+'</section>':`<section class="empty"><h3>${status!==200?'Ofertas temporariamente indisponíveis':itens.length?'Nenhum produto encontrado':'Nenhuma oferta recente por enquanto'}</h3><p>${status!==200?'Tente novamente mais tarde.':itens.length?'Tente outro termo de busca ou categoria.':'Novos produtos aparecerão aqui após a publicação no canal.'}</p>${status===200&&!itens.length?'<a class="join" href="/r/catalogo-telegram">Acompanhar próximas ofertas</a>':''}</section>`}
  <footer class="footer"><p><strong>Publicidade:</strong> alguns links são de afiliados; podemos receber comissão por compras elegíveis. Preços, descontos, avaliações e disponibilidade refletem a informação registrada na publicação, não uma consulta em tempo real.</p><p>Consulte os detalhes na loja antes de comprar. <a href="/privacidade.html">Privacidade</a></p></footer></main>${status===200&&cards?'<script src="/catalogo-cliques.js" defer></script>':''}</body></html>`;
  return new Response(method==='HEAD'?null:body,{status,headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'X-Robots-Tag':indexavel?'index, follow':'noindex, follow',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src https://http2.mlstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  }});
}
