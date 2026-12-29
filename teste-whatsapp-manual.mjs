import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {paginaDivulgacao} from './pagina-divulgacao.js';

const html=readFileSync(new URL('./public/divulgacao.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const origin='https://radar-afiliados.rmaciel277.workers.dev';
function ambiente(){
 const dom={},shares=[];
 function elemento(){return {children:[],append(...els){this.children.push(...els)},setAttribute(k,v){this[k]=v}}}
 const document={getElementById:id=>(dom[id]??=elemento()),createElement:elemento};
 const ctx=vm.createContext({document,URL,URLSearchParams,location:{origin},navigator:{share:async x=>shares.push(x)},fetch(){throw Error('Rede proibida')}});
 vm.runInContext(script,ctx);
 return {ctx,dom,shares,elemento};
}
const produto=()=>({id:7,titulo:'Oferta fictícia & +',loja:'Mercado Livre',categoria:'Tecnologia',validade:Date.now()+60000});
test('links Android distintos preservam legenda e link rastreável sem envio',()=>{
 const {ctx,shares}=ambiente(),p=produto(),texto=ctx.legendaProduto(p);
 const comum=ctx.linkWhatsApp(texto,'comum'),business=ctx.linkWhatsApp(texto,'business');
 assert.match(comum,/#Intent;scheme=whatsapp;package=com\.whatsapp;/);
 assert.match(business,/#Intent;scheme=whatsapp;package=com\.whatsapp\.w4b;/);
 for(const url of [comum,business]){
  const msg=decodeURIComponent(url.split('?text=')[1].split('#Intent')[0]);
  assert.equal(msg,texto);assert.match(msg,/#Publicidade/);assert.match(msg,/comissão/);
  assert.ok(msg.includes(origin+'/r/indicacao-produto?oferta=7'));
  assert.ok(url.includes('S.browser_fallback_url='+encodeURIComponent(origin+'/divulgacao?whatsapp_fallback=1')));
 }
 assert.throws(()=>ctx.linkWhatsApp(texto,'__proto__'),/inválido/);
 assert.equal(shares.length,0);
});
test('ações aguardam gesto e reavaliam validade; seletor não confirma publicação',async()=>{
 const {ctx,dom,shares,elemento}=ambiente(),p=produto(),container=elemento();
 ctx.acoesWhatsApp(container,()=>ctx.legendaProduto(p),'materialEstado');
 assert.equal(container.children.length,3);assert.equal(shares.length,0);
 const [comum,business,seletor]=container.children;
 assert.equal(comum.textContent,'Abrir WhatsApp comum');assert.equal(business.textContent,'Abrir WhatsApp Business');
 let bloqueios=0;const evento={preventDefault(){bloqueios++}};
 comum.onclick(evento);assert.equal(bloqueios,0);
 await seletor.onclick();assert.equal(shares.length,1);assert.equal(shares[0].text,ctx.legendaProduto(p));
 assert.match(dom.materialEstado.textContent,/Nenhuma publicação foi registrada/);
 p.validade=Date.now()-1;business.onclick(evento);assert.equal(bloqueios,1);
 await seletor.onclick();assert.equal(shares.length,1);assert.match(dom.materialEstado.textContent,/vencida/);
});
test('homologação e demo bloqueiam saída, inclusive por chamada direta',async()=>{
 const {ctx,shares,elemento}=ambiente();ctx.location.origin='https://preview.invalid';
 const container=elemento(),p=produto();
 ctx.acoesWhatsApp(container,()=>ctx.legendaProduto(p),'materialEstado');
 const [comum,business,seletor]=container.children;
 assert.equal(comum.href,undefined);assert.equal(business.href,undefined);assert.equal(seletor.disabled,true);
 let bloqueios=0;comum.onclick({preventDefault(){bloqueios++}});assert.equal(bloqueios,1);
 assert.throws(()=>ctx.linkWhatsApp('campanha'),/PRÉVIA/);
 await assert.rejects(()=>ctx.escolherWhatsApp('campanha'),/PRÉVIA/);assert.equal(shares.length,0);
});
test('painel conserva materiais, cópia e botões; HTML servido idêntico',async()=>{
 assert.equal(await paginaDivulgacao('GET').text(),html);
 assert.match(html,/Abrir WhatsApp comum/);assert.match(html,/Abrir WhatsApp Business/);
 assert.match(html,/Escolher aplicativo pelo Android/);
 assert.match(html,/Copiar legenda/);
 assert.match(html,/acoesWhatsApp\(el\('acoesMaterial'\)/);
 assert.match(html,/if\(c.canal==='WhatsApp'\)acoesWhatsApp/);
 assert.match(html,/Baixar arte 1:1/);assert.match(html,/Gerar vídeo silencioso 12 s/);
 assert.match(html,/anexe no grupo e cole a legenda/);
});
