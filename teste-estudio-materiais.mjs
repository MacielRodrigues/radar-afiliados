import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync('public/divulgacao.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const produto={link:'https://meli.la/ficticio',titulo:'Fone fictício',loja:'Mercado Livre',categoria:'Tecnologia',validade:Date.now()+86400000};
const buffer=(dur=8,pico=.5,canais=1)=>({duration:dur,numberOfChannels:canais,getChannelData:()=>Float32Array.from([0,pico,-pico])});
function ambiente(extra={}){
 const elems={},downloads=[],frames=[],calls=[],streamTracks=[],canvases=[];
 let tempo=0;
 const g={save(){},restore(){},scale(){},fillRect(){},fillText(s){frames.push(s)},measureText(s){return {width:s.length*25}}};
 const document={getElementById:id=>(elems[id]??={value:'',checked:false,replaceChildren(){},append(){}}),createElement:tag=>{
  if(tag==='canvas'){const c={width:0,height:0,getContext:()=>g,toDataURL:()=> 'data:image/png;base64,ZmFrZQ==',captureStream(){const tracks=[{kind:'video',stop(){calls.push('video-stop')}}];return {addTrack:t=>tracks.push(t),getTracks:()=>tracks,getAudioTracks:()=>tracks.filter(t=>t.kind==='audio')}}};canvases.push(c);return c}
  if(tag==='a')return {click(){downloads.push(this.download)}};
  return {};
 }};
 class Gravador{
  static isTypeSupported(m){return m==='video/webm;codecs=vp8,opus'||m==='video/webm;codecs=vp8'}
  constructor(stream,opt){streamTracks.push(stream.getTracks().map(t=>t.kind));this.mimeType=opt.mimeType;this.state='inactive'}
  start(){this.state='recording';calls.push('rec-start')}
  stop(){this.state='inactive';this.ondataavailable({data:new Blob(['ficticio'])});this.onstop();calls.push('rec-stop')}
 }
 const audioTrack={kind:'audio',stop(){calls.push('audio-stop')}};
 class AudioContext{
  state='suspended';
  async resume(){this.state='running'}
  async close(){this.state='closed';calls.push('ctx-close')}
  async decodeAudioData(){calls.push('decode');return buffer()}
  createMediaStreamDestination(){return {stream:{getAudioTracks:()=>[audioTrack],getTracks:()=>[audioTrack]}}}
  createBufferSource(){return {connect(){},start(){calls.push('audio-start')},stop(){calls.push('source-stop')}}}
  createGain(){return {gain:{value:1},connect(){}}}
 }
 const ctx=vm.createContext({URL,Blob,document,location:{origin:'https://radar-afiliados.rmaciel277.workers.dev'},MediaRecorder:Gravador,AudioContext,
 performance:{now:()=>tempo},setInterval:fn=>{queueMicrotask(()=>{const inicio=tempo;for(const ms of [1000,4500,8500,12000]){tempo=inicio+ms;fn()}});return 1},
 clearInterval(){},setTimeout:()=>2,clearTimeout(){},...extra});
 vm.runInContext(script,ctx);ctx.produto=produto;vm.runInContext("ofertasWhatsApp=[produto];el('ofertaWhatsApp').value='0'",ctx);
 return {ctx,elems,downloads,frames,calls,streamTracks,canvases};
}
test('roteiro automático curto, transparência comercial e proteção contra oferta vencida',()=>{
 const {ctx}=ambiente();
 assert.match(ctx.roteiroProduto(produto),/Publicidade.*Fone fictício.*comissão/);
 assert.match(ctx.roteiroProduto({...produto,titulo:'um produto com descrição extremamente extensa para qualquer oferta'}),/Radar Ofertas Brasil/);
 assert.throws(()=>ctx.roteiroProduto({...produto,validade:0}),/vencida/);
});
test('fala apenas em voz local brasileira; não chama voz remota ou idioma errado',()=>{
 const falas=[],vozes=[{lang:'pt-BR',localService:false},{lang:'en-US',localService:true},{lang:'pt_BR',localService:true}];let cancelou=0;
 class Utterance{constructor(t){this.text=t}}
 const {ctx}=ambiente({speechSynthesis:{getVoices:()=>vozes,speak:u=>falas.push(u),cancel:()=>cancelou++},SpeechSynthesisUtterance:Utterance});
 ctx.ouvirRoteiro(produto);assert.equal(falas.length,1);assert.equal(falas[0].voice,vozes[2]);assert.equal(falas[0].lang,'pt-BR');
 ctx.pararVozLocal();assert.equal(cancelou,1);
 vozes.pop();assert.throws(()=>ctx.ouvirRoteiro(produto),/Nenhuma voz pt-BR local/);assert.equal(falas.length,1);
});
test('validação de arquivo local, duração, silêncio e escopo da oferta',async()=>{
 const {ctx,elems,calls}=ambiente();
 assert.equal(ctx.validarBufferLocucao(buffer()),1);
 assert(ctx.validarBufferLocucao(buffer(8,1))<1);
 for(const b of [buffer(12),buffer(.1),buffer(8,0),buffer(8,.2,3)])assert.throws(()=>ctx.validarBufferLocucao(b));
 await assert.rejects(()=>ctx.carregarAudioLocucao({size:13*1024*1024,type:'audio/wav'},produto),/até 12 MB/);
 const a=await ctx.carregarAudioLocucao({size:100,type:'audio/wav',arrayBuffer:async()=>new ArrayBuffer(100)},produto);
 assert.equal(a.link,produto.link);assert(calls.includes('decode'));assert(calls.includes('ctx-close'));
 ctx.audioTeste=a;vm.runInContext('audioLocucao=audioTeste',ctx);
 assert.equal(ctx.audioParaProduto(produto),a.buffer);
 assert.throws(()=>ctx.audioParaProduto({...produto,link:'https://meli.la/outro'}),/Carregue um áudio/);
 elems.reusarLocucao.checked=true;assert.equal(ctx.audioParaProduto({...produto,link:'https://meli.la/outro'}),a.buffer);
 ctx.limparAudioLocucao();assert.throws(()=>ctx.audioParaProduto(produto),/Carregue um áudio/);
});
test('mixagem simulada: vídeo narrado tem uma faixa de áudio, inicia após gravação e libera recursos',async()=>{
 const {ctx,downloads,calls,streamTracks}=ambiente();
 ctx.audioTeste={link:produto.link,buffer:buffer()};vm.runInContext('audioLocucao=audioTeste',ctx);
 await ctx.baixarVideoProduto(produto,true);
 assert.deepEqual(streamTracks,[['video','audio']]);assert.deepEqual(downloads,['radar-oferta-ficticio-narrado.webm']);
 assert(calls.indexOf('audio-start')>calls.indexOf('rec-start'));assert(calls.includes('source-stop'));assert(calls.includes('ctx-close'));assert(calls.includes('video-stop'));
 await ctx.baixarVideoProduto(produto,false);assert.deepEqual(streamTracks[1],['video']);assert.equal(downloads[1],'radar-oferta-ficticio.webm');
 ctx.limparAudioLocucao();await assert.rejects(()=>ctx.baixarVideoProduto(produto,true),/Carregue um áudio/);
 assert.equal(downloads.length,2);
});


test('artes quadrada e vertical com dimensões, publicidade explícita, link direto e marca de prévia',()=>{
 const {ctx,frames,downloads,canvases}=ambiente();
 assert.match(ctx.legendaProduto(produto),/https:\/\/meli.la\/ficticio/);
 ctx.baixarArteProduto(produto,false);ctx.baixarArteProduto(produto,true);
 assert.deepEqual(canvases.map(c=>[c.width,c.height]),[[1080,1080],[1080,1920]]);
 assert.deepEqual(downloads,['radar-oferta-ficticio-quadrado.png','radar-oferta-ficticio-vertical.png']);
 assert.ok(frames.includes('Publicidade • Podemos receber comissão'));
 ctx.location.origin='https://teste.invalid';
 ctx.baixarArteProduto(produto,true);assert.ok(frames.includes('PRÉVIA — NÃO PUBLICAR'));
 assert.throws(()=>ctx.baixarArteProduto({...produto,validade:0},true),/vencida/);
});
test('troca de consulta ou credencial limpa foto, áudio, prévia e ações',()=>{
 const {ctx,elems}=ambiente();
 ctx.audioTeste={link:produto.link,buffer:buffer()};
 vm.runInContext('audioLocucao=audioTeste;el("reusarLocucao").checked=true',ctx);
 ctx.renderOfertasWhatsApp([]);
 assert.equal(elems.reusarLocucao.checked,false);
 assert.equal(elems.videoPreviaBox.hidden,true);
 assert.equal(elems.videoLocucao.disabled,true);
 assert.equal(elems.fotoMaterial.disabled,true);
 assert.throws(()=>ctx.audioParaProduto(produto),/Carregue um áudio/);
});
test('CSP autoriza apenas mídia blob no painel de divulgação; segurança restante permanece',async()=>{
 const {reforcarResposta}=await import('./seguranca.js');
 for(const path of ['/divulgacao','/divulgacao.html','/divulgacao/']){
  const h=reforcarResposta(new Response(''),path).headers;
  assert.match(h.get('Content-Security-Policy'),/media-src blob:; /);
  assert.match(h.get('Content-Security-Policy'),/connect-src 'self';/);
  assert.match(h.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 }
 assert.doesNotMatch(reforcarResposta(new Response(''),'/').headers.get('Content-Security-Policy'),/media-src/);
});
test('preço registrado e desconto validado: sem arredondamento para cima, parcelamento ou cupom omitido',()=>{
 const {ctx,frames}=ambiente();
 const p={...produto,preco:'Por R$ 19,90',anterior:'De R$ 39,80',desconto:'50% OFF'};
 const d=ctx.precoMaterial(p);assert.match(d.atual,/19,90/);assert.equal(d.desconto,50);
 assert.equal(ctx.precoMaterial({...p,desconto:'90% OFF'}).desconto,null);
 assert.equal(ctx.precoMaterial({...p,anterior:'De R$ 19,00'}).desconto,null);
 for(const preco of ['R$ 19,90 no Pix','A partir de R$ 19,90','R$ 19,90 com cupom','10x R$ 19,90','R$ 0,00','garantia'])assert.equal(ctx.precoMaterial({...p,preco}),null);
 ctx.baixarArteProduto(p,true);assert(frames.includes('PREÇO REGISTRADO NA OFERTA'));assert(frames.includes('-50%'));
});
test('foto original limitada à URL oficial revisada e sem credenciais, query ou outras origens',()=>{
 const {ctx}=ambiente();const foto='https://http2.mlstatic.com/D_NQ_NP_123-ABC.jpg';
 assert.equal(ctx.fotoOriginalPermitida({...produto,foto}),foto);
 for(const f of ['http://http2.mlstatic.com/D_NQ_NP_123.jpg','https://evil.invalid/D_NQ_NP_123.jpg','https://http2.mlstatic.com/D_NQ_NP_123.jpg?q=1','https://user@http2.mlstatic.com/D_NQ_NP_123.jpg','https://http2.mlstatic.com/outro.gif'])assert.equal(ctx.fotoOriginalPermitida({...produto,foto:f}),null);
});
test('ritmo conversado e escolha de voz local, sem voz online',()=>{
 const falas=[];const vozes=[{voiceURI:'a',lang:'pt-BR',localService:true,name:'A'},{voiceURI:'b',lang:'pt-BR',localService:true,name:'B'},{voiceURI:'c',lang:'pt-BR',localService:false,name:'C'}];
 class U{constructor(t){this.text=t}}
 const {ctx,elems}=ambiente({speechSynthesis:{getVoices:()=>vozes,speak:u=>falas.push(u),cancel(){}},SpeechSynthesisUtterance:U});
 ctx.atualizarVozesLocais();elems.vozLocalMaterial.value='b';ctx.document.getElementById('ritmoLocalMaterial').value='0.9';ctx.ouvirRoteiro(produto);assert.equal(falas[0].voice,vozes[1]);assert.equal(falas[0].rate,.9);
 elems.vozLocalMaterial.value='c';ctx.ouvirRoteiro(produto);assert.equal(falas[1].voice,vozes[0]);
});
