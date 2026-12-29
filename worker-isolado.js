// Entrada exclusiva para homologação. Nunca usar na branch main.
import base,{Fila as FilaBase} from './worker.js';
import {paginaDivulgacao} from './pagina-divulgacao.js';
import {motorVozGzip} from './voz-compacta.js';
import {clipesNeurais} from './voz-neural-clipes.js';

export const flagsIsoladas=Object.freeze({
  PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',MONITOR_INSCRITOS:'false',
  SHOPEE_ENABLED:'false',SHOPEE_CAPTACAO_ENABLED:'false',
  SHOPEE_LINKS_ENABLED:'false',SHOPEE_FLUXO_ENABLED:'false',
  RADAR_IA_OPENROUTER_TESTE:'false',RADAR_IA_CLOUDFLARE_TESTE:'false',
  RADAR_IA_GEMINI_TESTE:'false',RADAR_IA_GROQ_TESTE:'false',
  RADAR_IA_CAMPANHA_TESTE:'false',RADAR_MFA_REQUIRED:'true'
});
export function ambienteIsolado(raw){
  // Lista positiva. Mesmo segredos/bindings globais de produção são ignorados.
  return {...flagsIsoladas,FILA:raw.FILA,ASSETS:raw.ASSETS,RADAR_RATE_LIMIT:raw.RADAR_RATE_LIMIT,
    RADAR_ADMIN:raw.RADAR_ISOLADO_ADMIN,RADAR_MFA_SECRET:raw.RADAR_ISOLADO_MFA_SECRET};
}
export class Fila extends FilaBase{
  constructor(ctx,env){super(ctx,ambienteIsolado(env))}
}
// A amostra da API de divulgação exige autenticação; a demo separada usa apenas dados fictícios.
// Não existe no catálogo, na fila, no banco ou em endpoints de venda.
const ID_AMOSTRA=900000001;
const amostra=()=>({id:ID_AMOSTRA,titulo:'Produto fictício — demonstração de mídia',loja:'LOJA DE TESTE',categoria:'Homologação',validade:Date.now()+3600000});
const revisaoMidia=`
const areaTeste=document.createElement('section');
areaTeste.className='card';
areaTeste.innerHTML='<h2>Homologação: prévia da arte</h2><p>Produto fictício. Não publicar nem compartilhar.</p><button id="verArteTeste">Renderizar PNG de teste</button><p id="arteTesteStatus" role="status"></p><canvas id="arteTesteCanvas" hidden width="1080" height="1920" style="max-width:100%;height:auto"></canvas>';
el('estudioProduto').after(areaTeste);
el('verArteTeste').onclick=async()=>{
 const p=produtoAtual();
 const status=el('arteTesteStatus'),c=el('arteTesteCanvas');
 if(!p||p.id!==900000001){status.textContent='Consulte campanhas e selecione o produto fictício.';return}
 try{desenharProduto(c,p,null);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
 if(!blob||!blob.size)throw Error('PNG vazio');
 c.hidden=false;status.textContent='PNG gerado: '+c.width+' × '+c.height+' px; '+blob.size+' bytes.';
 }catch(e){status.textContent='Falha ao gerar PNG.';}
};
`;
// Demonstração sem acesso administrativo: somente dados inventados e mídia local.
// CSP impede chamadas de rede a partir desta página. Sem acesso ao Durable Object.
async function demoMidia(request,env){
 const url=new URL(request.url);
 if(env.RADAR_TESTE_ISOLADO!=='true'||url.origin==='https://radar-afiliados.rmaciel277.workers.dev')return new Response(null,{status:404});
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
 const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; img-src blob: data:; worker-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
 if(request.method==='HEAD')return new Response(null,{headers});
 const html=await paginaDivulgacao('GET').text();
 const demoScript=`
 document.title='Radar — laboratório de mídia';
 document.querySelector('header').innerHTML='<h1>Teste de vídeo e locução</h1><p>Produto fictício. Nenhum acesso à conta ou publicação. Arquivos ficam no aparelho.</p>';
 el('dados').hidden=false;
 renderMateriais([${JSON.stringify(amostra())}]);
 const nota=document.createElement('p');nota.textContent='Novo: voz neural com volume e agudos suavizados. Use a voz neural de demonstração, depois gere o vídeo com locução. Não é necessário baixar um modelo nem gravar a voz.';
 el('estudioProduto').prepend(nota);
 const auto=document.createElement('button');auto.id='audioAutomatico';auto.type='button';auto.className='secondary';auto.textContent='Gerar voz robótica (reserva offline)';
 el('locucaoProduto').querySelector('summary').after(auto);
 let sintetizando=false;
 const neural=document.createElement('button');neural.id='audioNeural';neural.type='button';neural.textContent='Usar voz neural (recomendada)';
 el('locucaoProduto').querySelector('summary').after(neural);
 const infoNeural=document.createElement('p');infoNeural.className='muted';infoNeural.textContent='Amostra neural pt-BR de demonstração, preparada com Piper. Para este teste, o áudio já vem pronto; não é síntese neural no celular.';
 neural.after(infoNeural);
 const clipNeural=${JSON.stringify(clipesNeurais.demo)};
 neural.onclick=async()=>{
  if(sintetizando||gerandoVideo)return;
  const p=produtoAtual();if(!produtoValido(p)||p.id!==900000001)return;
  pararVozLocal();limparAudioLocucao();atualizarLocucao(p);
  const versao=versaoAudio;let ctx;
  sintetizando=true;neural.disabled=true;auto.disabled=true;
  try{
   el('estadoLocucao').textContent='Carregando voz neural pt-BR…';
   ctx=contextoAudio();
   const bytes=Uint8Array.from(atob(clipNeural.base64),c=>c.charCodeAt(0));
   const buffer=await ctx.decodeAudioData(bytes.buffer);
   validarBufferLocucao(buffer);
   if(versao!==versaoAudio||produtoAtual()?.id!==p.id)return;
   el('reusarLocucao').checked=false;
   audioLocucao={id:p.id,buffer};
   el('estadoLocucao').textContent='Voz neural pronta ('+buffer.duration.toFixed(1)+' s). Toque em Gerar vídeo com locução.';
   infoNeural.textContent='Narração: '+clipNeural.roteiro;
  }catch(e){if(versao===versaoAudio)el('estadoLocucao').textContent='Não foi possível carregar a voz neural: '+e.message;}
  finally{if(ctx)await ctx.close().catch(()=>{});sintetizando=false;neural.disabled=false;auto.disabled=false;atualizarLocucao(produtoAtual());}
 };
 auto.onclick=async()=>{
  if(sintetizando||gerandoVideo)return;
  const p=produtoAtual();if(!produtoValido(p))return;
  pararVozLocal();limparAudioLocucao();atualizarLocucao(p);
  const versao=versaoAudio;
  sintetizando=true;auto.disabled=true;el('estadoLocucao').textContent='Preparando a narração pt-BR no aparelho…';
  let motor,ctx,timeout;
  try{
   if(typeof Worker!=='function')throw Error('Motor offline indisponível neste navegador.');
   motor=new Worker('/teste-midia/motor-voz.js');
   const wav=await new Promise((resolve,reject)=>{
    timeout=setTimeout(()=>reject(Error('Motor de voz demorou demais; tente mais tarde.')),25000);
    motor.onmessage=({data})=>data?.wav instanceof ArrayBuffer?resolve(data.wav):reject(Error(data?.error||'Motor retornou áudio inválido.'));
    motor.onerror=()=>reject(Error('Motor offline não pôde ser iniciado.'));
    motor.postMessage(roteiroProduto(p));
   });
   if(versao!==versaoAudio||produtoAtual()?.id!==p.id)return;
   ctx=contextoAudio();
   const buffer=await ctx.decodeAudioData(wav);
   validarBufferLocucao(buffer);
   if(versao!==versaoAudio||produtoAtual()?.id!==p.id)return;
   el('reusarLocucao').checked=false;
   audioLocucao={id:p.id,buffer};
   el('estadoLocucao').textContent='Narração pt-BR pronta ('+buffer.duration.toFixed(1)+' s). Toque em Gerar vídeo com locução.';
  }catch(e){if(versao===versaoAudio)el('estadoLocucao').textContent=e.message;}
  finally{clearTimeout(timeout);motor?.terminate();if(ctx)await ctx.close().catch(()=>{});sintetizando=false;auto.disabled=false;atualizarLocucao(produtoAtual());}
 };
 const btn=document.createElement('button');btn.id='audioTecnico';btn.type='button';btn.className='secondary';btn.textContent='Carregar sinal de áudio técnico (não é voz)';
 el('locucaoProduto').append(btn);
 btn.onclick=async()=>{
  const p=produtoAtual();let ctx;
  try{
   ctx=contextoAudio();const taxa=ctx.sampleRate;const b=ctx.createBuffer(1,Math.round(taxa*2.5),taxa);const c=b.getChannelData(0);
   for(let i=0;i<c.length;i++){const t=i/taxa;c[i]=0.12*Math.sin(2*Math.PI*(t<1.25?440:660)*t)*Math.min(1,t/0.06,(2.5-t)/0.06);}
   validarBufferLocucao(b);audioLocucao={id:p.id,buffer:b};el('estadoLocucao').textContent='Sinal técnico local pronto (2,5 s; não contém fala). Gere o vídeo com locução para testar a faixa.';
   atualizarLocucao(p);
  }catch(e){el('estadoLocucao').textContent='Sinal de teste indisponível.';}
  finally{if(ctx)await ctx.close().catch(()=>{});}
 };
 `;
 const style='<style>main>section:first-child{display:none!important}#dados>*:not(#estudioProduto){display:none!important}#estudioProduto{margin:0 auto;max-width:720px}</style>';
 return new Response(html.replace('</head>',style+'</head>').replace('</script>',demoScript+'\n</script>'),{headers});
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/teste-midia')return demoMidia(request,env);
    if(path==='/teste-midia/motor-voz.js'){
      const u=new URL(request.url);
      if(env.RADAR_TESTE_ISOLADO!=='true'||u.origin==='https://radar-afiliados.rmaciel277.workers.dev')return new Response(null,{status:404});
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      const headers={'Content-Encoding':'gzip','Content-Type':'application/javascript; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=3600','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'none'; object-src 'none'"};
      if(request.method==='HEAD')return new Response(null,{headers});
      // Compiled payload is independent of the static-asset binding in preview.
      const bin=atob(motorVozGzip);
      const bytes=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      return new Response(bytes,{encodeBody:'manual',headers});
    }
    const response=await base.fetch(request,ambienteIsolado(env));
    if(request.method==='GET'&&path==='/api/divulgacao'&&response.ok){
      const data=await response.json();
      return Response.json({...data,materiais:[...(data.materiais||[]),amostra()]},{headers:response.headers});
    }
    if(request.method==='GET'&&['/divulgacao','/divulgacao/','/divulgacao.html'].includes(path)&&response.ok){
      const html=await response.text();
      const headers=new Headers(response.headers);
      headers.delete('content-length');headers.delete('etag');
      return new Response(html.replace('</script>',revisaoMidia+'\n</script>'),{status:response.status,headers});
    }
    return response;
  },
  async scheduled(){ /* Cron intencionalmente desativado, inclusive disparo acidental. */ }
};
