import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker,{Fila} from './worker.js';
const origem='https://radar-afiliados.rmaciel277.workers.dev';
const html=readFileSync(new URL('./public/divulgacao.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function navegador(origemLocal=origem){
 const dom={},shares=[],copies=[],abertos=[];
 function elem(){return {children:[],value:'',append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},setAttribute(k,v){this[k]=v}}}
 const document={getElementById:id=>(dom[id]??=elem()),createElement:elem};
 const ctx=vm.createContext({document,URL,URLSearchParams,location:{origin:origemLocal},navigator:{share:async x=>shares.push(x),clipboard:{writeText:async x=>copies.push(x)}},window:{open(...x){abertos.push(x)}},fetch(){throw Error('Rede proibida')}});
 vm.runInContext(js,ctx);return {ctx,dom,shares,copies,abertos,elem};
}
const produto=()=>({titulo:'Oferta fictícia & +',link:'https://meli.la/ficticio',loja:'Mercado Livre',preco:'Por R$ 19,90',validade:Date.now()+60000});
test('API autenticada oferece apenas publicações válidas, preserva dados e falha isolada',async()=>{
 const db=new DatabaseSync(':memory:');let falha=false,rede=0;
 const sql={exec(q,...a){if(falha&&q.includes('SELECT titulo,link,atualizado,validade,publicacao_json FROM ofertas'))throw Error('Falha simulada');const rows=db.prepare(q).all(...a);return {toArray:()=>rows}}};
 const env={RADAR_ADMIN:'ficticio',PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
 const fila=new Fila({storage:{sql}},env);env.FILA={idFromName:x=>x,get:()=>fila};
 const anterior=globalThis.fetch;globalThis.fetch=async()=>{rede++;throw Error('Rede proibida')};
 const agora=Date.now();
 const raw=db.prepare('INSERT INTO ofertas(titulo,link,estado,real_envio,validade,atualizado,horario,publicacao_json,erro) VALUES(?,?,?,?,?,?,?,?,?)');
 for(const [titulo,link,estado,real,validade] of [['Publicada','https://meli.la/abc','publicada',1,agora+60000],['Antiga recente','https://meli.la/def','publicada',1,null],['Vencida','https://meli.la/ghi','publicada',1,agora-1],['Agendada','https://meli.la/jkl','agendada',1,agora+60000],['Simulada','https://meli.la/mno','simulada',0,agora+60000],['Link inválido','https://example.invalid/pqr','publicada',1,agora+60000]])raw.run(titulo,link,estado,real,validade,agora-1000,agora-1000,null,'DADO_PRIVADO');
 const snapshot=JSON.stringify(db.prepare('SELECT * FROM ofertas ORDER BY id').all());
 const req=(key='ficticio',method='GET')=>worker.fetch(new Request(origem+'/api/divulgacao',{method,headers:{Authorization:'Bearer '+key}}),env);
 try{
  assert.equal((await req('errada')).status,401);assert.equal((await req('ficticio','POST')).status,405);
  const r=await req();assert.equal(r.status,200);assert.match(r.headers.get('Cache-Control'),/no-store/);
  const d=await r.json();assert.equal(d.campanhas.length,10);assert.equal(d.automatico,false);assert.equal(d.ofertasWhatsAppDisponivel,true);
  assert.equal(d.ofertasWhatsApp.length,2);assert.ok(d.ofertasWhatsApp.every(x=>x.validade>agora));assert.doesNotMatch(JSON.stringify(d.ofertasWhatsApp),/DADO_PRIVADO|Vencida|Agendada|Simulada|Link inválido/);
  assert.equal(d.ofertasWhatsApp.find(x=>x.titulo==='Antiga recente').validade,agora-1000+86400000);
  falha=true;const q=await req();assert.equal(q.status,200);const f=await q.json();assert.equal(f.ofertasWhatsAppDisponivel,false);assert.deepEqual(f.ofertasWhatsApp,[]);assert.equal(f.campanhas.length,10);
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM ofertas ORDER BY id').all()),snapshot);assert.equal(rede,0);
 }finally{globalThis.fetch=anterior;db.close()}
});
test('WhatsApp comum e Business: legenda com link original e escolha manual',async()=>{
 const {ctx,dom,shares,copies,abertos}=navegador();const p=produto();
 ctx.renderOfertasWhatsApp([p,{...p},{...p,link:'https://evil.invalid/abc'},{...p,validade:0}]);
 assert.equal(dom.ofertaWhatsApp.children.length,1);
 const legenda=dom.legendaWhatsApp.value;
 assert.match(legenda,/#Publicidade/);assert.match(legenda,/comissão/);assert.match(legenda,/Preço registrado/);assert.ok(legenda.includes(p.link));
 const [a,b,escolher,copiar]=dom.acoesWhatsApp.children;
 assert.match(a.href,/#Intent;scheme=whatsapp;package=com\.whatsapp;/);
 assert.match(b.href,/#Intent;scheme=whatsapp;package=com\.whatsapp\.w4b;/);
 assert.equal(decodeURIComponent(a.href.split('?text=')[1].split('#Intent')[0]),legenda);
 assert.equal(shares.length,0);assert.equal(abertos.length,0);
 let barrado=0;const evento={preventDefault(){barrado++}};
 a.onclick(evento);assert.equal(barrado,0);
 await escolher.onclick();assert.equal(shares.length,1);assert.equal(shares[0].text,legenda);
 copiar.onclick();assert.equal(copies[0],legenda);
 p.validade=Date.now()-1;b.onclick(evento);assert.equal(barrado,1);
 await escolher.onclick();assert.equal(shares.length,1);assert.match(dom.estadoWhatsApp.textContent,/vencida/);
});
test('preview não abre apps nem copia novas ofertas; erro de catálogo não mascara campanhas',async()=>{
 const {ctx,dom,shares,copies}=navegador('https://preview.invalid');ctx.renderOfertasWhatsApp([produto()]);
 assert.match(dom.legendaWhatsApp.value,/PRÉVIA/);
 const [a,b,escolher,copiar]=dom.acoesWhatsApp.children;
 assert.equal(a.href,undefined);assert.equal(b.href,undefined);assert.equal(escolher.disabled,true);assert.equal(copiar.disabled,true);
 let bloqueado=0;a.onclick({preventDefault(){bloqueado++}});assert.equal(bloqueado,1);
 await escolher.onclick();copiar.onclick();assert.equal(shares.length,0);assert.equal(copies.length,0);
 ctx.renderOfertasWhatsApp([],false);assert.match(dom.estadoWhatsApp.textContent,/temporariamente indisponíveis/);
});
test('página servida idêntica, recursos existentes e configuração de produção preservados',async()=>{
 const {paginaDivulgacao}=await import('./pagina-divulgacao.js');
 assert.equal(await paginaDivulgacao('GET').text(),html);
 assert.match(html,/Baixar arte quadrada/);assert.match(html,/Baixar arte vertical/);assert.match(html,/Desempenho dos últimos 7 dias/);
 assert.match(html,/if\(c.canal==='WhatsApp'\)acoesWhatsApp/);
 const c=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));
 assert.equal(c.name,'radar-afiliados');assert.equal(c.main,'worker.js');assert.equal(c.keep_vars,true);
 assert.deepEqual(c.triggers.crons,['*/15 * * * *']);assert.equal(c.vars.DIVULGACAO_PUBLICAR,'false');assert.equal(c.previews.vars.PUBLICAR,'false');
});
