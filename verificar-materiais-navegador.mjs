// Teste offline em Chromium real. Requer Playwright, Chromium e FFprobe locais.
// Nenhuma conexão ou publicação real; todas as requisições são interceptadas.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {paginaDivulgacao} from './pagina-divulgacao.js';
import {reforcarResposta} from './seguranca.js';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const pasta=await mkdtemp(join(tmpdir(),'radar-materiais-'));
let browser;
const origem='http://localhost:8765';
const p={titulo:'Fone de ouvido sem fio — oferta fictícia para homologação',link:'https://meli.la/ficticio',loja:'Mercado Livre',categoria:'Tecnologia',validade:Date.now()+600000};
const q={...p,titulo:'Produto alternativo fictício',link:'https://meli.la/alternativo'};
const htmlResposta=reforcarResposta(paginaDivulgacao('GET'),'/divulgacao');
const html=await htmlResposta.text();
const headers=Object.fromEntries(htmlResposta.headers);
const dados={ofertasWhatsApp:[p,q,{...q,validade:0}],ofertasWhatsAppDisponivel:true,campanhas:[],inscritos:{},cliques:0,destinosAutorizados:0,automatico:false,envios:[],recomendacao:'Teste',};
const wav=()=>{
 const sampleRate=16000,n=sampleRate*2,b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(sampleRate,24);b.writeUInt32LE(sampleRate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(3500*Math.sin(2*Math.PI*440*i/sampleRate)),44+2*i);
 return b;
};
const pngDim=b=>[b.readUInt32BE(16),b.readUInt32BE(20)];
async function arquivo(page,botao){
 const evento=page.waitForEvent('download',{timeout:25000});
 await botao.click();const d=await evento;
 const path=join(pasta,d.suggestedFilename());await d.saveAs(path);return path;
}
const probe=path=>JSON.parse(execFileSync(process.env.FFPROBE||'ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{encoding:'utf8'}));
try {
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 let externos=0,consultas=0;
 await ctx.route('**/*',route=>{
  const r=route.request();
  if(r.url()===origem+'/divulgacao'&&r.method()==='GET')return route.fulfill({status:200,headers,body:html});
  if(r.url()===origem+'/api/divulgacao'&&r.method()==='GET'&&r.headers().authorization==='Bearer ficticio'){
   consultas++;return route.fulfill({json:dados});
  }
  externos++;return route.abort();
 });
 const page=await ctx.newPage();const erros=[];page.on('pageerror',e=>erros.push(e.message));page.on('console',m=>{if(m.type()==='error')erros.push(m.text())});
 await page.goto(origem+'/divulgacao');
 assert.equal(await page.locator('#dados').isVisible(),false);
 await page.locator('#chave').fill('ficticio');await page.locator('#atualizar').click();await page.locator('#dados').waitFor({state:'visible'});
 assert.equal(await page.locator('#ofertaWhatsApp option').count(),2);
 assert.match(await page.locator('#legendaWhatsApp').inputValue(),/PRÉVIA.*NÃO PUBLICAR/);
 assert.match(await page.locator('#legendaWhatsApp').inputValue(),/https:\/\/meli.la\/ficticio/);
 const quadrado=await arquivo(page,page.getByRole('button',{name:'Baixar arte 1:1',exact:true}));
 const vertical=await arquivo(page,page.getByRole('button',{name:'Baixar arte 9:16',exact:true}));
 assert.deepEqual(pngDim(await readFile(quadrado)),[1080,1080]);assert.deepEqual(pngDim(await readFile(vertical)),[1080,1920]);
 console.log('OK artes PNG quadrada e vertical reais, link e legenda preservados.');
 // Carrega uma imagem PNG de teste local; nenhum upload.
 await page.locator('#fotoMaterial').setInputFiles({name:'foto-teste.png',mimeType:'image/png',buffer:await readFile(quadrado)});
 await page.waitForFunction(()=>document.getElementById('materialEstado').textContent.includes('Foto local carregada'));
 const silencio=await arquivo(page,page.getByRole('button',{name:'Gerar vídeo silencioso 12 s',exact:true}));
 await page.waitForFunction(()=>document.getElementById('videoPrevia').readyState>=1);
 assert.equal(await page.locator('#videoPreviaBox').isVisible(),true);
 const v=probe(silencio);assert.equal(v.streams.filter(s=>s.codec_type==='audio').length,0);
 const vs=v.streams.find(s=>s.codec_type==='video');assert.deepEqual([vs.width,vs.height],[720,1280]);
 console.log('OK arquivo de vídeo silencioso real e prévia reproduzível sob CSP.');
 await page.locator('#locucaoProduto summary').click();
 await page.locator('#audioLocucao').setInputFiles({name:'sinal-tecnico-ficticio.wav',mimeType:'audio/wav',buffer:wav()});
 await page.waitForFunction(()=>!document.getElementById('videoLocucao').disabled);
 const narrado=await arquivo(page,page.locator('#videoLocucao'));
 await page.waitForFunction(()=>document.getElementById('videoPrevia').readyState>=1);
 const a=probe(narrado);assert.equal(a.streams.filter(s=>s.codec_type==='audio').length,1);assert.equal(a.streams.filter(s=>s.codec_type==='video').length,1);
 const audioDecoded=execFileSync(process.env.FFMPEG||'ffmpeg',['-v','error','-i',narrado,'-map','0:a:0','-f','s16le','-ac','1','-ar','16000','-'],{maxBuffer:5*1024*1024});
 let pico=0;for(let i=0;i+1<audioDecoded.length;i+=2)pico=Math.max(pico,Math.abs(audioDecoded.readInt16LE(i)));assert.ok(pico>300);
 console.log('OK vídeo com áudio local real, faixa decodificada e sinal não silencioso.');
 await page.locator('#ofertaWhatsApp').selectOption('1');assert.equal(await page.locator('#fotoMaterial').inputValue(),'');assert.equal(await page.locator('#audioLocucao').inputValue(),'');assert.equal(await page.locator('#videoPreviaBox').isVisible(),false);
 assert.equal(await page.locator('#videoLocucao').isDisabled(),true);
 await page.locator('#chave').fill('outra');assert.equal(await page.locator('#dados').isVisible(),false);assert.equal(await page.locator('#ofertaWhatsApp option').count(),0);
 assert.equal(await page.locator('#videoLocucao').isDisabled(),true);assert.equal(consultas,1);assert.equal(externos,0);assert.deepEqual(erros,[]);
 console.log('OK limpeza de mídia e autenticação, sem rede externa nem erro do navegador.');
}finally{await browser?.close();await rm(pasta,{recursive:true,force:true})}
