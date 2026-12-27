const DIA=86400000;
const MAX=50;
const escapar=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function linkPermitido(valor){
  try{
    const u=new URL(valor);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!/^\/[A-Za-z0-9_-]{2,200}\/?$/.test(u.pathname))return null;
    if(u.hostname==='meli.la')return {link:u.href,loja:'Mercado Livre'};
    if(['s.shopee.com.br','shope.ee'].includes(u.hostname))return {link:u.href,loja:'Shopee'};
  }catch{}
  return null;
}
// Somente links curtos oficiais já publicados; nunca inclui prévias ou fila interna.
// Sem validade explícita, limita a exposição a 24h após a publicação.
export function catalogo(sql,agora=Date.now()){
  return sql.exec(`SELECT titulo,link,atualizado,validade FROM ofertas
    WHERE estado='publicada' AND real_envio=1 AND atualizado<=?
    AND ((validade IS NOT NULL AND validade>?) OR (validade IS NULL AND atualizado>?))
    ORDER BY atualizado DESC,id DESC LIMIT ?`,agora,agora,agora-DIA,MAX).toArray()
    .flatMap(x=>{
      const destino=linkPermitido(x.link);
      if(!destino||typeof x.titulo!=='string'||!x.titulo.trim()||x.titulo.length>240)return [];
      return [{titulo:x.titulo,...destino,publicado:x.atualizado}];
    });
}
const data=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
export function paginaCatalogo(itens,method='GET',status=200){
  const cards=itens.map(item=>`<article class="offer">
    <span class="store">${escapar(item.loja)}</span>
    <h3>${escapar(item.titulo)}</h3>
    <p class="time">Publicado em ${escapar(data.format(new Date(item.publicado)))} (Brasília)</p>
    <a class="buy" href="${escapar(item.link)}" target="_blank" rel="sponsored noopener noreferrer">Ver preço e produto <span aria-hidden="true">↗</span></a>
  </article>`).join('');
  const body=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Confira as ofertas recentes divulgadas pelo Radar Ofertas Brasil."><title>Radar Ofertas Brasil | Ofertas recentes</title>
  <style>
  *{box-sizing:border-box}body{margin:0;color:#142b35;background:#f4f7f5;font:16px/1.5 system-ui,-apple-system,sans-serif}a{color:#075c41}a:focus-visible{outline:3px solid #e7b53b;outline-offset:3px}.wrap{max-width:1060px;margin:auto;padding:0 20px}.top{background:#fff;border-bottom:1px solid #dce5df}.top .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-top:18px;padding-bottom:18px}.brand{display:flex;gap:10px;align-items:center;text-decoration:none;font-weight:800;color:#123c32}.mark{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:#075d45;color:#fff;font-weight:900}.nav{font-size:14px;font-weight:650;text-decoration:none}.hero{background:#093d32;color:#fff;margin-top:24px;padding:clamp(24px,5vw,48px);border-radius:20px}.hero h1{font-size:clamp(28px,5vw,43px);line-height:1.12;letter-spacing:-.03em;margin:0 0 12px}.hero p{margin:0 0 20px;max-width:580px;color:#e1f2e9}.join,.buy{display:inline-flex;justify-content:space-between;align-items:center;gap:12px;font-weight:750;text-decoration:none;border-radius:10px;padding:12px 16px}.join{background:#d5f5b7;color:#143b29}.section{margin:30px 0 16px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.section h2{font-size:23px;margin:0}.section p{font-size:14px;color:#52665c;margin:0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:16px}.offer{background:#fff;border:1px solid #dce5df;border-radius:16px;padding:20px;display:flex;flex-direction:column;min-width:0}.store{font-size:12px;color:#315b49;font-weight:700}.offer h3{font-size:19px;line-height:1.35;margin:10px 0 4px;overflow-wrap:anywhere}.time{color:#52665c;font-size:12px;margin:8px 0 20px}.buy{background:#075d45;color:#fff;margin-top:auto}.empty{background:#fff;padding:26px;border:1px solid #dce5df;border-radius:16px}.empty h3{margin:0 0 8px}.empty p{margin:0;color:#52665c}footer{margin-top:30px;padding:18px 0 30px;border-top:1px solid #dce5df;color:#52665c;font-size:13px}footer p{margin:8px 0}@media(max-width:480px){.wrap{padding:0 14px}.hero{margin-top:14px}.join{width:100%}}
  </style></head><body><header class="top"><div class="wrap"><a class="brand" href="/ofertas"><span class="mark" aria-hidden="true">R</span> Radar Ofertas Brasil</a><a class="nav" href="https://radar-brasil-em-foco.blogspot.com/">Rota da Pauta ↗</a></div></header><main class="wrap"><section class="hero"><h1>Encontre ofertas em um só lugar</h1><p>Veja os produtos divulgados no nosso canal e confira os valores diretamente na loja.</p><a class="join" href="/r/catalogo-telegram">Acompanhar no Telegram <span aria-hidden="true">↗</span></a></section><div class="section"><h2>Ofertas recentes</h2><p>${status===200?itens.length+' '+(itens.length===1?'produto':'produtos'):''}</p></div>
  ${cards?'<section class="grid" aria-label="Produtos">'+cards+'</section>':`<section class="empty"><h3>${status===200?'Nenhuma oferta recente por enquanto':'Ofertas temporariamente indisponíveis'}</h3><p>${status===200?'Novos produtos aparecerão aqui após a publicação no canal.':'Tente novamente mais tarde.'}</p></section>`}
  <footer><p>Alguns links são de afiliados; podemos receber comissão por compras elegíveis. Preços e disponibilidade podem mudar. Esta página não confirma estoque, descontos ou atribuição de comissão.</p><p>Consulte os detalhes na loja antes de comprar. <a href="/privacidade.html">Privacidade</a></p></footer></main></body></html>`;
  return new Response(method==='HEAD'?null:body,{status,headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  }});
}
