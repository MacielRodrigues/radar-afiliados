// Exclusivamente para a branch teste-materiais-v1-4-16. NÃO MESCLAR EM main.
// Sem bindings, banco, segredos, cron, publicação ou fetch externo.
import {paginaDivulgacao} from './pagina-divulgacao.js';
import {reforcarResposta} from './seguranca.js';
const HOST='teste-materiais-v1-4-16-radar-afiliados.rmaciel277.workers.dev';
const base={
 titulo:'Fone de ouvido — OFERTA FICTÍCIA, NÃO COMPRAR',loja:'Mercado Livre',categoria:'Tecnologia',
 link:'https://meli.la/ficticio',preco:'Por R$ 19,90',anterior:'De R$ 39,80',desconto:'50% OFF',validade:0
};
function dados(){
 const p={...base,validade:Date.now()+3600000};
 return {ofertasWhatsApp:[p,{...p,titulo:'Produto alternativo — TESTE FICTÍCIO',link:'https://meli.la/alternativo'},{...p,titulo:'Oferta vencida de teste',link:'https://meli.la/vencida',validade:0}],ofertasWhatsAppDisponivel:true,campanhas:[],inscritos:{},cliques:0,destinosAutorizados:0,automatico:false,envios:[],recomendacao:'Apenas teste. Sem vendas ou publicações.'};
}
// O código de aplicação não é substituído: instrumentação só desta página de teste,
// com diagnósticos derivados dos arquivos efetivamente gerados.
const bancada=`
<section id="bancadaTeste"><h2>Laboratório de materiais · v1.4.16</h2>
<p><strong>APENAS TESTE — NÃO PUBLICAR.</strong> Todos os produtos e preços são fictícios. Nenhuma credencial real deve ser informada.</p>
<button id="iniciarBancada" type="button">Iniciar teste fictício</button>
<div id="diagnosticos" hidden style="margin-top:16px"><button id="imagemFicticia" type="button" class="secondary">Inserir ilustração de produto fictício</button><p id="pngDiag" role="status">Artes: aguardando geração.</p><div id="imagensDiag" style="display:flex;gap:10px;flex-wrap:wrap"></div>
<p id="videoDiag" role="status">Vídeo: aguardando geração.</p>
<p id="audioDiag" role="status">Áudio: aguardando teste.</p>
<button id="audioTecnico" type="button" class="secondary">Carregar áudio técnico fictício (2 s)</button>
<p class="muted">O áudio técnico é um tom de verificação, não uma narração. Gere o vídeo com locução após carregá-lo. Revise a reprodução.</p></div></section>`;
const script=`
<script>
(function(){
 const g=id=>document.getElementById(id);
 g('iniciarBancada').onclick=()=>{g('chave').value='ficticio';g('atualizar').click();g('diagnosticos').hidden=false;};
 g('imagemFicticia').onclick=async()=>{
  try{
   const p=produtoAtual();if(!produtoValido(p)||gerandoVideo)throw Error('Selecione a oferta de teste.');
   limparFoto();const v=versaoFoto;
   const c=document.createElement('canvas');c.width=900;c.height=650;const d=c.getContext('2d');
   d.fillStyle='#fbfaf7';d.fillRect(0,0,900,650);
   // Ilustração original, não foto comercial: apenas verificar encaixe e destaque.
   d.fillStyle='#dedcd7';d.beginPath();d.ellipse(450,550,265,29,0,0,Math.PI*2);d.fill();
   d.lineWidth=57;d.lineCap='round';d.strokeStyle='#182523';d.beginPath();d.arc(450,330,213,Math.PI,Math.PI*2);d.stroke();
   d.lineWidth=12;d.strokeStyle='#485b54';d.beginPath();d.arc(450,330,188,Math.PI,Math.PI*2);d.stroke();
   d.fillStyle='#182523';d.beginPath();d.roundRect(211,299,125,204,45);d.fill();d.beginPath();d.roundRect(564,299,125,204,45);d.fill();
   d.fillStyle='#485b54';d.beginPath();d.roundRect(251,321,68,160,28);d.fill();d.beginPath();d.roundRect(581,321,68,160,28);d.fill();
   d.fillStyle='#293835';d.font='600 25px system-ui';d.textAlign='center';d.fillText('ILUSTRAÇÃO FICTÍCIA',450,611);
   const b=await createImageBitmap(c);
   if(v!==versaoFoto||produtoAtual()!==p||gerandoVideo){b.close();return;}
   fotoMaterial=b;g('estadoFotoMaterial').textContent='Ilustração de teste carregada. Não corresponde a produto real.';atualizarMaterial();
   g('pngDiag').textContent='Ilustração fictícia pronta. Gere uma arte para conferir o resultado.';
  }catch(e){g('pngDiag').textContent=e.message}
 };
 const baixador=downloadMaterial;
 const achados=new Map();
 downloadMaterial=function(url,nome){
  baixador(url,nome);
  if(!nome.endsWith('.png'))return;
  try{
   const bytes=Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0));
   const d=new DataView(bytes.buffer);
   if(d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a)throw Error('Formato inválido');
   const w=d.getUint32(16),h=d.getUint32(20);
   const tipo=w===1080&&h===1080?'quadrada':w===1080&&h===1920?'vertical':'dimensão inesperada';
   achados.set(tipo,w+' × '+h+' px, '+Math.round(bytes.length/1024)+' KB');
   g('pngDiag').textContent='PNG real: '+Array.from(achados,([k,v])=>k+' '+v).join(' · ');
   const img=document.createElement('img');img.alt='Arte fictícia '+tipo;img.src=url;img.style.cssText='width:calc(50% - 5px);max-width:170px;height:auto;object-fit:contain;align-self:flex-start';
   g('imagensDiag').append(img);
  }catch(e){g('pngDiag').textContent='Erro na verificação PNG: '+e.message;}
 };
 const mostrar=mostrarPreviaVideo;
 mostrarPreviaVideo=function(blob,nome){
  mostrar(blob,nome);
  g('videoDiag').textContent='Arquivo real: '+nome+' · '+blob.type+' · '+Math.round(blob.size/1024)+' KB';
  g('audioDiag').textContent=nome.includes('-narrado')?'Verificando áudio decodificado…':'Vídeo silencioso solicitado.';
  if(nome.includes('-narrado'))(async()=>{
   let ctx;
   try{
    ctx=contextoAudio();const a=await ctx.decodeAudioData(await blob.arrayBuffer());let pico=0;
    for(let c=0;c<a.numberOfChannels;c++){const dados=a.getChannelData(c);for(let i=0;i<dados.length;i++)pico=Math.max(pico,Math.abs(dados[i]));}
    g('audioDiag').textContent='Áudio real decodificado: '+a.numberOfChannels+' canal(is), '+a.duration.toFixed(1)+' s, pico '+pico.toFixed(3)+(pico>.001?' — sinal presente.':' — sinal silencioso.');
   }catch(e){g('audioDiag').textContent='Decodificação separada não disponível neste navegador. A reprodução ainda deve ser verificada.';}
   finally{await ctx?.close().catch(()=>{})}
  })();
 };
 // Gera somente um sinal de teste não musical, local, sem modelo de voz.
 g('audioTecnico').onclick=async()=>{
  try{
   const p=produtoAtual();if(!produtoValido(p))throw Error('Selecione uma oferta fictícia válida.');
   const n=32000,ab=new ArrayBuffer(44+n*2),v=new DataView(ab);
   function str(o,s){for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))}
   str(0,'RIFF');v.setUint32(4,ab.byteLength-8,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*2,true);
   for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(3500*Math.sin(2*Math.PI*440*i/16000)),true);
   audioLocucao=await carregarAudioLocucao(new File([ab],'teste-tecnico.wav',{type:'audio/wav'}),p);
   g('estadoLocucao').textContent='Áudio técnico local pronto (2 s).';g('audioDiag').textContent='Sinal técnico carregado. Gere o vídeo com locução.';
   g('locucaoProduto').open=true;atualizarLocucao(p);
  }catch(e){g('audioDiag').textContent=e.message;}
 };
})();
</script>`;
export default {async fetch(req){
 const url=new URL(req.url);
 if(url.hostname!==HOST)return new Response('Laboratório disponível apenas na prévia designada.',{status:404});
 if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Somente leitura',{status:405});
 if(url.pathname==='/api/divulgacao'){
  if(req.headers.get('Authorization')!=='Bearer ficticio')return new Response('Use exclusivamente a chave fictícia de teste.',{status:401});
  return reforcarResposta(Response.json(dados()),url.pathname);
 }
 if(['/','/divulgacao','/divulgacao/','/divulgacao.html'].includes(url.pathname)){
  const inicial=await paginaDivulgacao('GET').text();
  const html=inicial.replace('<main>','<main>'+bancada).replace('</body>',script+'</body>');
  const r=reforcarResposta(new Response(req.method==='HEAD'?null:html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}}),'/divulgacao');
  // Somente na bancada: PNG local detalhado (data:); política da candidata intacta.
  const h=new Headers(r.headers);h.set('Content-Security-Policy',h.get('Content-Security-Policy').replace(/img-src[^;]*;/,'img-src data: blob:;'));
  return new Response(r.body,{headers:h});
 }
 if(url.pathname==='/api/status')return Response.json({versao:'1.4.15',modo:'laboratorio-ficticio',publicacao:false,credenciais:false,redeExterna:false});
 return new Response('Não disponível nesta bancada.',{status:404});
}};
