import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {paginaDivulgacao} from './pagina-divulgacao.js';
const html=readFileSync('public/divulgacao.html','utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
test('pedido de voz contém somente dados necessários e respeita validade e prévia',()=>{
 const elems={};
 const ctx=vm.createContext({URL,Blob,document:{getElementById:id=>elems[id]??={value:'',checked:false,replaceChildren(){},append(){}},createElement:()=>({})},location:{origin:'https://teste.invalid'}});
 vm.runInContext(script,ctx);
 const p={link:'https://meli.la/ficticio',titulo:'Fone fictício',validade:Date.now()+60000,token:'nao exportar'};
 const r=ctx.criarPedidoVoz(p);
 assert.equal(r.previa,true);assert.deepEqual(Object.keys(r).sort(),['previa','roteiro','schema','validade']);
 assert.match(r.roteiro,/Publicidade.*Fone fictício.*comissão/);
 assert.throws(()=>ctx.criarPedidoVoz({...p,validade:0}),/vencida/);
});
test('HTML servido e arquivo público são idênticos',async()=>{
 assert.equal(await paginaDivulgacao('GET').text(),html);
});
