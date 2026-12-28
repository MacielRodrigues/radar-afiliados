import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../worker.js';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const ui=html.slice(html.indexOf('function erroAcesso('),html.indexOf("el('validarAcesso').onclick"));
const criarUI=(chave,chamarAdmin)=>{
 const elementos={validarAcesso:{disabled:false},acessoResultado:{textContent:''},chave:{value:chave}};
 const ctx=vm.createContext({el:id=>elementos[id],chamarAdmin});
 vm.runInContext(ui,ctx);
 return {elementos,verificar:()=>vm.runInContext('verificarAcesso()',ctx)};
};
test('diagnóstico chama somente /api/status, interpreta aprovação e não encaminha senha',async()=>{
 let chamadas=0;
 const {elementos,verificar}=criarUI('chave-ficticia',async(url,opts)=>{
  chamadas++;assert.equal(url,'/api/status');assert.equal(opts.method,'GET');
  return Response.json({painelConfigurado:true,versao:'1.5.8-preview',modo:'teste'});
 });
 await verificar();
 assert.equal(chamadas,1);
 assert.match(elementos.acessoResultado.textContent,/Acesso administrativo aprovado/);
 assert(!elementos.acessoResultado.textContent.includes('chave-ficticia'));
});
test('diagnóstico diferencia 401, MFA, 403, 429, 503 e resposta pública',async()=>{
 for(const [status,headers,trecho] of [
  [401,{},/chave administrativa não reconhecida/],[401,{'X-Radar-MFA':'required'},/autenticador/],
  [403,{},/desativada/],[429,{},/limite de segurança/],[503,{},/indisponível/]
 ]){
  const {elementos,verificar}=criarUI('chave-ficticia',async()=>new Response('segredo-ficticio',{status,headers}));
  await verificar();assert.match(elementos.acessoResultado.textContent,trecho);
  assert(!elementos.acessoResultado.textContent.includes('segredo-ficticio'));
  assert.equal(elementos.validarAcesso.disabled,false);
 }
 const {elementos,verificar}=criarUI('chave-ficticia',async()=>Response.json({versao:'1.5.8-preview'}));
 await verificar();assert.match(elementos.acessoResultado.textContent,/sem autenticação administrativa/);
});
test('entrada vazia, espaço e chave Groq são detectados localmente sem solicitação',async()=>{
 for(const valor of ['', ' chave ', 'gsk_ficticia']){
  const {elementos,verificar}=criarUI(valor,async()=>assert.fail('não deveria acessar servidor'));
  await verificar();assert(elementos.acessoResultado.textContent);
 }
});
test('rota existente de status distingue autenticação sem fila ou provedor',async()=>{
 const origem='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
 const e={RADAR_ADMIN:'chave-ficticia',PUBLICAR:'false',RADAR_RATE_LIMIT:{limit:async()=>({success:true})}};
 const get=(key,env=e)=>worker.fetch(new Request(origem+'/api/status',{headers:key===null?{}:{Authorization:'Bearer '+key}}),env);
 assert.equal((await get('errada')).status,401);
 const publico=await(await get(null)).json();assert.equal(publico.painelConfigurado,undefined);
 const ok=await(await get('chave-ficticia')).json();assert.equal(ok.painelConfigurado,true);assert.equal(ok.modo,'teste');
 const mfa=await get('chave-ficticia',{...e,RADAR_MFA_SECRET:'A'.repeat(32)});
 assert.equal(mfa.status,401);assert.equal(mfa.headers.get('X-Radar-MFA'),'required');
 assert.equal((await get('chave-ficticia',{...e,RADAR_RATE_LIMIT:undefined})).status,503);
 assert.equal((await get('chave-ficticia',{...e,RADAR_RATE_LIMIT:{limit:async()=>({success:false})}})).status,429);
});
