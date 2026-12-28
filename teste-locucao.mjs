import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync('public/divulgacao.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const produto={id:1,titulo:'Fone fictício',loja:'Mercado Livre',categoria:'Tecnologia',validade:Date.now()+86400000};
const buffer=(dur=8,pico=.5,canais=1)=>({duration:dur,numberOfChannels:canais,getChannelData:()=>Float32Array.from([0,pico,-pico])});
function ambiente(extra={}){
 const elems={},downloads=[],frames=[],calls=[],streamTracks=[];
 let tempo=0;
 const g={save(){},restore(){},scale(){},fillRect(){},fillText(s){frames.push(s)},measureText(s){return {width:s.length*25}}};
 const document={getElementById:id=>(elems[id]??={value:'',checked:false,replaceChildren(){},append(){}}),createElement:tag=>{
  if(tag==='canvas')return {width:0,height:0,getContext:()=>g,toDataURL:()=> 'data:image/png;base64,ZmFrZQ==',captureStream(){const tracks=[{kind:'video',stop(){calls.push('video-stop')}}];return {addTrack:t=>tracks.push(t),getTracks:()=>tracks,getAudioTracks:()=>tracks.filter(t=>t.kind==='audio')}}};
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
 vm.runInContext(script,ctx);ctx.produto=produto;vm.runInContext('materiais=[produto];el("produtoMaterial").value=String(produto.id)',ctx);
 return {ctx,elems,downloads,frames,calls,streamTracks};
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
 assert.equal(a.id,1);assert(calls.includes('decode'));assert(calls.includes('ctx-close'));
 ctx.audioTeste=a;vm.runInContext('audioLocucao=audioTeste',ctx);
 assert.equal(ctx.audioParaProduto(produto),a.buffer);
 assert.throws(()=>ctx.audioParaProduto({...produto,id:2}),/Carregue um áudio/);
 elems.reusarLocucao.checked=true;assert.equal(ctx.audioParaProduto({...produto,id:2}),a.buffer);
 ctx.limparAudioLocucao();assert.throws(()=>ctx.audioParaProduto(produto),/Carregue um áudio/);
});
test('mixagem simulada: vídeo narrado tem uma faixa de áudio, inicia após gravação e libera recursos',async()=>{
 const {ctx,downloads,calls,streamTracks}=ambiente();
 ctx.audioTeste={id:1,buffer:buffer()};vm.runInContext('audioLocucao=audioTeste',ctx);
 await ctx.baixarVideoProduto(produto,true);
 assert.deepEqual(streamTracks,[['video','audio']]);assert.deepEqual(downloads,['radar-produto-1-narrado.webm']);
 assert(calls.indexOf('audio-start')>calls.indexOf('rec-start'));assert(calls.includes('source-stop'));assert(calls.includes('ctx-close'));assert(calls.includes('video-stop'));
 await ctx.baixarVideoProduto(produto,false);assert.deepEqual(streamTracks[1],['video']);assert.equal(downloads[1],'radar-produto-1.webm');
 ctx.limparAudioLocucao();await assert.rejects(()=>ctx.baixarVideoProduto(produto,true),/Carregue um áudio/);
 assert.equal(downloads.length,2);
});

test('kit offline: três quadros, roteiro e validade sem credenciais',()=>{
 const {ctx,frames}=ambiente();
 const kit=ctx.criarKitOffline(produto);
 assert.equal(kit.schema,1);assert.equal(kit.id,produto.id);assert.equal(kit.validade,produto.validade);
 assert.equal(kit.previa,false);assert.equal(kit.quadros.length,3);assert.match(kit.roteiro,/Publicidade/);
 assert.deepEqual(Object.keys(kit).sort(),['id','legenda','previa','quadros','roteiro','schema','titulo','validade']);
 assert(frames.includes('Confira esta oferta'));assert(frames.includes('Consulte preço e disponibilidade'));assert(frames.includes('Acesse o link da legenda'));
 ctx.location.origin='https://preview.invalid';assert.equal(ctx.criarKitOffline(produto).previa,true);
 assert.throws(()=>ctx.criarKitOffline({...produto,validade:0}),/vencida/);
});
