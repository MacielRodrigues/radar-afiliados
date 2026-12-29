import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {paginaDivulgacao} from './pagina-divulgacao.js';

const html=readFileSync(new URL('./public/divulgacao.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const origin='https://radar-afiliados.rmaciel277.workers.dev';
function ambiente(){
 const dom={},aberturas=[];
 const document={getElementById:id=>(dom[id]??={}),createElement:()=>({})};
 const ctx=vm.createContext({document,URL,location:{origin},window:{open(...args){aberturas.push(args)}},fetch(){throw Error('Rede proibida')}});
 vm.runInContext(script,ctx);
 return {ctx,dom,aberturas};
}
test('abre seletor oficial somente por ação da pessoa, com link rastreável e aviso comercial',()=>{
 const {ctx,dom,aberturas}=ambiente();
 assert.equal(aberturas.length,0);
 const p={id:7,titulo:'Oferta fictícia & +',loja:'Mercado Livre',categoria:'Tecnologia',validade:Date.now()+60000};
 ctx.compartilharProdutoWhatsApp(p);
 assert.equal(aberturas.length,1);
 const [href,alvo,flags]=aberturas[0],url=new URL(href);
 assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/');
 assert.deepEqual([...url.searchParams.keys()],['text']);
 const texto=url.searchParams.get('text');
 assert.equal(texto,ctx.legendaProduto(p));assert.match(texto,/#Publicidade/);assert.match(texto,/comissão/);
 assert.ok(texto.includes(origin+'/r/indicacao-produto?oferta=7'));
 assert.equal(alvo,'_blank');assert.equal(flags,'noopener,noreferrer');
 assert.match(dom.materialEstado.textContent,/Nenhuma publicação foi registrada/);
 assert.throws(()=>ctx.compartilharProdutoWhatsApp({...p,validade:Date.now()-1}),/vencida/);
 assert.equal(aberturas.length,1);
});
test('homologação e demonstração não abrem WhatsApp nem com chamada direta',()=>{
 const {ctx,aberturas}=ambiente();
 ctx.location.origin='https://preview.invalid';
 const p={id:900000001,titulo:'Produto fictício',loja:'Teste',validade:Date.now()+60000};
 assert.throws(()=>ctx.compartilharProdutoWhatsApp(p),/PRÉVIA/);
 assert.throws(()=>ctx.abrirWhatsApp('campanha'),/PRÉVIA/);
 assert.equal(aberturas.length,0);
});
test('painel conserva estúdio e botões; HTML servidor idêntico',async()=>{
 assert.equal(await paginaDivulgacao('GET').text(),html);
 assert.match(html,/Abrir WhatsApp com legenda/);
 assert.match(html,/nome==='Abrir WhatsApp com legenda'&&emTeste\(\)/);
 assert.match(html,/nome==='Abrir WhatsApp'&&emTeste\(\)/);
 assert.match(html,/Baixar arte 1:1/);assert.match(html,/Gerar vídeo silencioso 12 s/);
 assert.match(html,/anexe no grupo e cole a legenda/);
});
