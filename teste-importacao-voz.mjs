import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('public/divulgacao.html','utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function ambiente(){
 const elems={};let decoded=0,closed=0;
 class AudioContext {
  async decodeAudioData(){decoded++;return {duration:1,numberOfChannels:1,getChannelData:()=>[.2]}}
  async close(){closed++}
 }
 const ctx=vm.createContext({URL,Blob,AudioContext,document:{getElementById:id=>elems[id]??={value:'',checked:false,replaceChildren(){},append(){}},createElement:()=>({})},location:{origin:'https://teste.invalid'}});
 vm.runInContext(script,ctx);
 return {ctx,stat:()=>[decoded,closed]};
}
const p={link:'https://meli.la/ficticio',titulo:'Fone fictício',validade:Date.now()+60000};
test('áudio com 0 bytes é recusado antes de tentar decodificar',async()=>{
 const {ctx,stat}=ambiente();
 await assert.rejects(()=>ctx.carregarAudioLocucao({size:0,type:'audio/wav'},p),/vazio \(0 bytes\)/);
 assert.deepEqual(stat(),[0,0]);
});
test('arquivo truncado no transporte não vira áudio pronto',async()=>{
 const {ctx,stat}=ambiente();
 await assert.rejects(()=>ctx.carregarAudioLocucao({size:100,type:'audio/wav',arrayBuffer:async()=>new ArrayBuffer(0)},p),/incompleto/);
 assert.deepEqual(stat(),[0,1]);
});
test('WAV íntegro segue para o decodificador existente',async()=>{
 const {ctx,stat}=ambiente();
 const result=await ctx.carregarAudioLocucao({size:100,type:'audio/wav',arrayBuffer:async()=>new ArrayBuffer(100)},p);
 assert.equal(result.link,p.link);assert.deepEqual(stat(),[1,1]);
});
