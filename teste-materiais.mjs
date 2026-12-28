import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker,{Fila} from './worker.js';
const db=new DatabaseSync(':memory:');
const sql={exec(q,...p){const rows=db.prepare(q).all(...p);return {toArray:()=>rows}}};
const env={RADAR_ADMIN:'teste-ficticio',PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
const fila=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>fila};
let rede=0;global.fetch=async()=>{rede++;throw Error('Rede externa proibida')};
const base='https://radar-afiliados.rmaciel277.workers.dev',agora=Date.now(),dia=86400000;
const get=(path,method='GET',admin=true)=>worker.fetch(new Request(base+path,{method,headers:admin?{Authorization:'Bearer teste-ficticio'}:{}}),env);
for(const [id,titulo,estado,real,validade,link] of [[1,'Fone fictício','publicada',1,agora+dia,'https://meli.la/ficticio'],[2,'Vencida','publicada',1,agora-1,'https://meli.la/vencida'],[3,'Simulada','simulada',0,agora+dia,'https://meli.la/simulada'],[4,'Inválida','publicada',1,agora+dia,'https://example.invalid/abc'],[5,'Sem validade','publicada',1,null,'https://s.shopee.com.br/abc']]){
 db.prepare('INSERT INTO ofertas(id,titulo,link,estado,real_envio,validade,atualizado,horario,erro) VALUES(?,?,?,?,?,?,?,?,?)').run(id,titulo,link,estado,real,validade,agora-1000,agora-1000,'privado');
}
test('materiais apenas para ofertas públicas válidas; proteção e ausência de mutações',async()=>{
 assert.equal((await get('/api/divulgacao','GET',false)).status,401);
 assert.equal((await get('/api/divulgacao','POST')).status,405);
 const r=await get('/api/divulgacao');assert.equal(r.status,200);const p=await r.json();
 assert.equal(p.campanhas.length,10);assert.equal(p.materiais.length,2);
 assert.deepEqual(p.materiais.map(x=>x.id).sort(),[1,5]);
 assert.deepEqual(Object.keys(p.materiais[0]).sort(),['categoria','id','loja','titulo','validade']);
 assert.equal(p.materiais.find(x=>x.id===5).validade,agora-1000+dia);
 assert.doesNotMatch(JSON.stringify(p.materiais),/privado|meli\.la|Vencida|Simulada|Inválida/);
 assert.equal(p.cliques,0);assert.equal(db.prepare('SELECT count(*) n FROM ofertas').get().n,5);assert.equal(rede,0);
});
test('legenda, arte, boa delimitação de texto e aviso de prévia',()=>{
 const html=readFileSync('public/divulgacao.html','utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const elem={},arquivos=[],canvases=[],textos=[];
 const g={save(){},restore(){},scale(){},fillRect(){},drawImage(){},fillText(s){textos.push(s)},measureText(s){return {width:s.length*35}}};
 const document={getElementById:id=>(elem[id]??={}),createElement:tag=>{
  if(tag==='canvas'){const c={getContext:()=>g,toDataURL:()=> 'data:image/png;base64,FAKE'};canvases.push(c);return c}
  if(tag==='a')return {click(){arquivos.push(this.download)}};return {};
 }};
 const ctx=vm.createContext({document,URL,location:{origin:base}});vm.runInContext(script,ctx);
 const p={id:1,titulo:'Fone fictício',loja:'Mercado Livre',categoria:'Tecnologia',validade:agora+dia};
 assert.match(ctx.legendaProduto(p),/#Publicidade/);assert.match(ctx.legendaProduto(p),/comissão/);
 assert(ctx.legendaProduto(p).includes(base+'/r/indicacao-produto?oferta=1'));
 assert.throws(()=>ctx.legendaProduto({...p,validade:agora-1}),/vencida/);
 ctx.baixarArteProduto(p,false);ctx.baixarArteProduto(p,true);
 assert.deepEqual(canvases.map(c=>[c.width,c.height]),[[1080,1080],[1080,1920]]);
 assert.deepEqual(arquivos,['radar-produto-1-quadrado.png','radar-produto-1-vertical.png']);
 assert(textos.includes('Fone fictício'));assert(textos.includes('Publicidade • Podemos receber comissão'));
 ctx.location.origin='https://preview.invalid';assert.match(ctx.legendaProduto(p),/NÃO PUBLICAR/);
 ctx.baixarArteProduto(p,true);assert(textos.includes('PRÉVIA — NÃO PUBLICAR'));
 assert.equal(rede,0);
});
test('fluxo de vídeo simulado: detecção do formato, gravação, download e liberação da câmera virtual',async()=>{
 const script=readFileSync('public/divulgacao.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
 const p={id:7,titulo:'Produto fictício',loja:'Mercado Livre',categoria:'Tecnologia',validade:agora+dia};
 const elem={},downloads=[],frames=[],calls=[];let tempo=0,parou=0,codec='';
 const g={save(){},restore(){},scale(){},fillRect(){},fillText(s){frames.push(s)},measureText(s){return {width:s.length*25}}};
 const document={getElementById:id=>(elem[id]??={value:'',replaceChildren(){},append(){}}),createElement:tag=>{
  if(tag==='canvas')return {width:0,height:0,getContext:()=>g,captureStream(fps){assert.equal(fps,24);assert.equal(this.width,720);assert.equal(this.height,1280);return {getTracks:()=>[{stop(){parou++}}]}}};
  if(tag==='a')return {click(){downloads.push(this.download)}};
  return {};
 }};
 class Gravador{
  static isTypeSupported(m){return m==='video/webm;codecs=vp8'}
  constructor(stream,opt){codec=opt.mimeType;this.mimeType=codec;this.state='inactive'}
  start(){this.state='recording';calls.push('start')}
  stop(){this.state='inactive';this.ondataavailable({data:new Blob(['ficticio'])});this.onstop();calls.push('stop')}
 }
 const ctx=vm.createContext({document,location:{origin:base},URL,Blob,MediaRecorder:Gravador,performance:{now:()=>tempo},
 setInterval:fn=>{queueMicrotask(()=>{for(const ms of [1000,4500,8500,12000]){tempo=ms;fn()}});return 1},
 clearInterval(){},setTimeout:()=>2,clearTimeout(){}});
 vm.runInContext(script,ctx);ctx.produto=p;
 vm.runInContext('materiais=[produto];el("produtoMaterial").value=String(produto.id)',ctx);
 await ctx.baixarVideoProduto(p);
 assert.equal(codec,'video/webm;codecs=vp8');assert.deepEqual(calls,['start','stop']);assert.equal(parou,1);
 assert.deepEqual(downloads,['radar-produto-7.webm']);assert(frames.includes('Confira esta oferta'));assert(frames.includes('Consulte preço e disponibilidade'));assert(frames.includes('Acesse o link da legenda'));
 assert.equal(elem.produtoMaterial.disabled,false);assert.equal(elem.fotoMaterial.disabled,false);
 ctx.MediaRecorder=undefined;await assert.rejects(()=>ctx.baixarVideoProduto(p),/não suportada/);
});
