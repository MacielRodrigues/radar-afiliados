import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {clipesNeurais} from './voz-neural-clipes.js';
import worker from './worker-isolado.js';
test('clipes neurais pt-BR distintos, decodificáveis e dentro de 12 s',()=>{
 for(const [key,clip] of Object.entries(clipesNeurais)){
  assert.match(clip.roteiro,/Publicidade/);assert.match(clip.roteiro,/comissão/);
  const mp3=Buffer.from(clip.base64,'base64');assert.ok(mp3.length>10000&&mp3.length<180000);
  const p=spawnSync('ffmpeg',['-v','error','-xerror','-f','mp3','-i','pipe:0','-f','s16le','-ac','1','-ar','24000','pipe:1'],{input:mp3,maxBuffer:2000000});
  assert.equal(p.status,0,p.stderr.toString());
  const seconds=p.stdout.length/48000;assert.ok(seconds>3&&seconds<=11.5,key+': '+seconds);
  assert.ok(Math.abs(seconds-clip.duracao)<0.2);
  assert.ok(p.stdout.some(x=>x!==0));
  let peak=0;for(let i=0;i<p.stdout.length;i+=2)peak=Math.max(peak,Math.abs(p.stdout.readInt16LE(i))/32768);
  assert.ok(peak>0.02&&peak<0.32,key+": pico "+peak);
 }
 assert.notEqual(clipesNeurais.demo.base64,clipesNeurais.generico.base64);
});
test('somente laboratório isolado expõe clipe de teste neural e não solicita rede',async()=>{
 const request=new Request('https://homologacao.invalid/teste-midia');
 const resp=await worker.fetch(request,{RADAR_TESTE_ISOLADO:'true'});
 assert.equal(resp.status,200);
 assert.match(resp.headers.get('Content-Security-Policy'),/connect-src 'none'/);
 const html=await resp.text();
 assert.match(html,/Usar voz neural \(recomendada\)/);
 assert.ok(html.includes(clipesNeurais.demo.base64));
 assert.ok(!html.includes(clipesNeurais.generico.base64));
 assert.match(html,/não é síntese neural no celular/);
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 const prod=await worker.fetch(new Request('https://radar-afiliados.rmaciel277.workers.dev/teste-midia'),{RADAR_TESTE_ISOLADO:'true'});
 assert.equal(prod.status,404);
});
