import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import vm from 'node:vm';
import worker from './worker-isolado.js';
import {paginaDivulgacao} from './pagina-divulgacao.js';

const ambiente={RADAR_TESTE_ISOLADO:'true',get FILA(){throw Error('A demo não pode acessar a fila')}};
const base='https://homologacao.invalid';
test('demo sem senha, banco ou rede, somente no ambiente de homologação',async()=>{
 const req=(url,method='GET',env=ambiente)=>worker.fetch(new Request(url,{method}),env);
 const r=await req(base+'/teste-midia');assert.equal(r.status,200);
 assert.match(r.headers.get('Content-Security-Policy'),/connect-src 'none'/);
 assert.match(r.headers.get('Content-Security-Policy'),/media-src blob:/);
 assert.match(r.headers.get('X-Robots-Tag'),/noindex/);
 const html=await r.text();assert.match(html,/id="videoPrevia" controls playsinline/);
 assert.match(html,/Produto fictício/);assert.match(html,/Sinal técnico local pronto/);
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 assert.equal((await req(base+'/teste-midia','POST')).status,405);
 assert.equal((await req(base+'/teste-midia','GET',{})).status,404);
 assert.equal((await req('https://radar-afiliados.rmaciel277.workers.dev/teste-midia')).status,404);
 assert.equal(await(await req(base+'/teste-midia','HEAD')).text(),'');
 assert.equal(await paginaDivulgacao('GET').text(),readFileSync('public/divulgacao.html','utf8'));
});
test('prévia cria URL local, permite baixar, informa metadados e término e libera URL',()=>{
 const elems={},revogados=[];
 const element=()=>({value:'',textContent:'',hidden:false,replaceChildren(){},append(){},pause(){this.pausado=true},load(){},removeAttribute(k){delete this[k]}});
 const document={getElementById:id=>elems[id]??=element(),createElement:element};
 const ctx=vm.createContext({document,location:{origin:base},Blob,URL:{createObjectURL:()=> 'blob:local/teste',revokeObjectURL:u=>revogados.push(u)}});
 const script=readFileSync('public/divulgacao.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 vm.runInContext(script,ctx);
 ctx.mostrarPreviaVideo(new Blob(['amostra'],{type:'video/webm'}),'amostra.webm');
 assert.equal(elems.videoPrevia.src,'blob:local/teste');assert.equal(elems.videoPreviaBaixar.download,'amostra.webm');
 Object.assign(elems.videoPrevia,{videoWidth:720,videoHeight:1280,duration:12,currentTime:12});
 elems.videoPrevia.onloadedmetadata();assert.match(elems.videoPreviaEstado.textContent,/720 × 1280 px; 12.0 s/);
 elems.videoPrevia.onended();assert.match(elems.videoPreviaEstado.textContent,/Reprodução concluída/);
 ctx.limparPreviaVideo();assert.equal(elems.videoPreviaBox.hidden,true);assert.deepEqual(revogados,['blob:local/teste']);
});
