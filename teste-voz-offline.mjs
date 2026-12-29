import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import worker from './worker-isolado.js';
const compressed=fs.readFileSync(new URL('./public/voz/motor.js.gz',import.meta.url));
const engine=gunzipSync(compressed).toString('utf8');
test('síntese pt-BR de roteiros distintos sem acesso à rede',()=>{
 const output=[];
 const ctx=vm.createContext({console:{warn(){},log(){},error(){}},self:{postMessage:data=>output.push(data)},setTimeout,clearTimeout});
 vm.runInContext(engine,ctx,{timeout:20000});
 for(const texto of ['Publicidade. Confira esta oferta no Radar Ofertas Brasil. Consulte o preço e a disponibilidade na loja. Podemos receber comissão.','Publicidade. Confira uma lanterna. Veja o preço na loja. Podemos receber comissão.']){
  ctx.texto=texto;
  vm.runInContext('self.onmessage({data:texto})',ctx,{timeout:15000});
 }
 for(const o of output){
  assert.ok(o.wav,o.error);
  const b=Buffer.from(o.wav);assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WAVE');
  const dur=(b.length-44)/44100;assert.ok(dur>2&&dur<=11.5);assert.ok(b.subarray(44).some(x=>x!==0));
 }
 assert.notDeepEqual(Buffer.from(output[0].wav),Buffer.from(output[1].wav));
 ctx.texto='x'.repeat(261);vm.runInContext('self.onmessage({data:texto})',ctx);assert.match(output.at(-1).error,/inválido/);
});
test('motor só é servido em homologação e sem acesso à rede',async()=>{
 const url='https://homologacao.invalid/teste-midia/motor-voz.js';let calls=0;
 const env={RADAR_TESTE_ISOLADO:'true',ASSETS:{fetch:async()=>{calls++;return new Response(compressed,{headers:{'Content-Type':'application/gzip'}})}}};
 const ok=await worker.fetch(new Request(url),env);assert.equal(ok.status,200);assert.equal(ok.headers.get('Content-Encoding'),'gzip');assert.equal(gunzipSync(Buffer.from(await ok.arrayBuffer())).toString('utf8'),engine);assert.match(ok.headers.get('Content-Security-Policy'),/connect-src 'none'/);
 assert.equal((await worker.fetch(new Request(url),{})).status,404);
 assert.equal((await worker.fetch(new Request('https://radar-afiliados.rmaciel277.workers.dev/teste-midia/motor-voz.js'),env)).status,404);
 assert.equal((await worker.fetch(new Request(url,{method:'POST'}),env)).status,405);
 assert.equal(calls,1);
 const page=await worker.fetch(new Request('https://homologacao.invalid/teste-midia'),env);
 const html=await page.text();assert.match(html,/Gerar narração automática/);assert.match(page.headers.get('Content-Security-Policy'),/worker-src 'self'/);
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
});
