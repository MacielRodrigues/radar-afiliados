// Prévia exclusiva: produtos fictícios, nenhuma leitura de clientes, fila ou canais externos.
import {selecionarOfertas} from '../selecao.js';
import {MODELO_CF,origemCloudflare} from './cloudflare-ai.mjs';
import {MODELO as MODELO_OR,origemPermitida} from './openrouter.mjs';
import {statusGroq,chamadaGroq} from './groq.mjs';
import {statusGemini,chamadaGemini} from './gemini.mjs';
const PREVIEW='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const DIA=86400000;
const TABELAS={cloudflare:'radar_ia_teste_cloudflare',openrouter:'radar_ia_teste_openrouter',groq:'radar_ia_teste_groq',gemini:'radar_ia_teste_gemini'};
const ANGULOS=['economia','praticidade','comparacao'];
const resposta=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
export const origemCampanha=(e,o)=>e.PUBLICAR==='false'&&e.RADAR_IA_CAMPANHA_TESTE==='true'&&e.RADAR_IA_PREVIEW_ORIGIN===PREVIEW&&o===PREVIEW;
export function amostra(agora){
 const base={provedor:'mercadolivre',disponivel:true,verificadoEm:agora,validade:agora+3600000};
 const itens=[
  {...base,id:'DEMO_A',titulo:'Kit de ferramentas (exemplo)',preco:79.9,precoOriginal:119.9,comissao:12,avaliacao:4.8,vendidos:900},
  {...base,id:'DEMO_B',titulo:'Organizador de mesa (exemplo)',preco:39.9,precoOriginal:59.9,comissao:10,avaliacao:4.6,vendidos:330},
  {...base,id:'DEMO_C',titulo:'Cabo USB (exemplo)',preco:19.9,precoOriginal:20.9,comissao:4,avaliacao:3.2,vendidos:8},
  {...base,id:'DEMO_D',titulo:'Suporte de celular (exemplo)',preco:29.9,precoOriginal:49.9,comissao:8,avaliacao:4.7,vendidos:110,disponivel:false}
 ];
 const r=selecionarOfertas(itens,{agora,limit:3});
 return {recebidos:r.recebidos,rejeitados:r.rejeitados,candidatos:r.selecionados.map(({id,titulo,preco,desconto,comissao,avaliacao,vendidos,pontuacao})=>({id,titulo,preco,desconto,comissao,avaliacao,vendidos,pontuacao}))};
}
const prompt=candidatos=>'Teste com produtos FICTÍCIOS. Avalie desconto, comissão, nota e vendas. Escolha somente um ID elegível e um ângulo criativo. Responda só JSON com duas chaves: {"id":"DEMO_A","angulo":"economia"}. Ângulos aceitos: economia, praticidade, comparacao. Não invente fatos. Candidatos: '+JSON.stringify(candidatos);
export function validarEscolha(texto,candidatos){
 if(typeof texto!=='string'||texto.length>256)return null;
 try{
  const d=JSON.parse(texto.trim());
  if(!d||Array.isArray(d)||Object.keys(d).sort().join(',')!=='angulo,id'||!ANGULOS.includes(d.angulo))return null;
  const produto=candidatos.find(p=>p.id===d.id);
  if(!produto)return null;
  return {produto,angulo:d.angulo};
 }catch{return null;}
}
const reais=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n);
export function prepararAnuncio(escolha){
 const p=escolha.produto;
 const abertura={economia:'Compare o preço antes de comprar.',praticidade:'Confira se o produto atende à sua necessidade.',comparacao:'Compare as opções e as condições da oferta.'}[escolha.angulo];
 return {rotulo:'EXEMPLO FICTÍCIO — NÃO PUBLICAR',titulo:p.titulo,legenda:'#Publicidade | '+p.titulo+' — preço fictício: '+reais(p.preco)+'. '+abertura+' Em uma campanha real, valide preço e estoque e insira o link oficial de afiliado.',roteiro:['Apresentação do produto','Mostrar somente características verificadas','Convidar a conferir o link oficial após revisão'],link:null,publicar:false};
}
export async function orquestrar({provedores,dados,modo}){
 const tentativas=[];
 for(const p of provedores){
  if(!['cloudflare','openrouter','groq','gemini'].includes(p.id)||tentativas.some(t=>t.provedor===p.id))continue;
  const estado=p.disponivel();
  if(estado!=='disponivel'){tentativas.push({provedor:p.id,estado});continue;}
  if(!p.reservar()){tentativas.push({provedor:p.id,estado:'intervalo_minimo'});continue;}
  let r;
  try{r=await p.responder(prompt(dados.candidatos));}
  catch{r={estado:'falha_provedor'};}
  const escolha=r?.estado==='ok'?validarEscolha(r.texto,dados.candidatos):null;
  const final=escolha?'aprovado':r?.estado==='ok'?'resposta_invalida':r?.estado||'falha_provedor';
  p.finalizar(final);
  tentativas.push({provedor:p.id,estado:final});
  if(escolha)return {modo,estado:'aprovado',provedor:p.id,tentativas,dados,escolha:escolha.produto,angulo:escolha.angulo,anuncio:prepararAnuncio(escolha),publicar:false};
  // Custo inesperado ou sem comprovação: interrompe todo o lote.
  if(final==='custo_nao_confirmado'||final==='bloqueio_financeiro')break;
 }
 return {modo,estado:'indisponivel',tentativas,dados,anuncio:null,publicar:false};
}
const cfLivre=e=>origemCloudflare(e,PREVIEW)&&e.RADAR_IA_CF_PLANO_FREE==='true'&&Date.parse(e.RADAR_IA_CF_FREE_ATE)>Date.now()&&typeof e.RADAR_AI?.run==='function';
const orLivre=e=>origemPermitida(e,PREVIEW)&&typeof e.RADAR_OPENROUTER_API_KEY==='string'&&/^sk-or-v1-[A-Za-z0-9_-]{16,256}$/.test(e.RADAR_OPENROUTER_API_KEY);
async function chamadaCF(e,p){
 try{
  const d=await e.RADAR_AI.run(MODELO_CF,{messages:[{role:'user',content:p}],max_completion_tokens:128,temperature:0,stream:false,chat_template_kwargs:{enable_thinking:false}});
  const m=d?.choices?.length===1?d.choices[0]?.message:null;
  return {estado:'ok',texto:m&&!m.tool_calls?.length?m.content:d?.response};
 }catch(err){
  const s=String(err?.message??'');return {estado:/\b(429|3036)\b/.test(s)?'limite_provedor':/\b(402|403|5035)\b/.test(s)?'acesso_negado':'falha_provedor'};
 }
}
async function chamadaOR(e,p,transport=fetch){
 try{
  const res=await transport('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+e.RADAR_OPENROUTER_API_KEY},body:JSON.stringify({model:MODELO_OR,messages:[{role:'user',content:p}],max_tokens:128,stream:false,plugins:[],provider:{allow_fallbacks:false,data_collection:'deny',max_price:{prompt:0,completion:0,request:0}}})});
  if(!res.ok){await res.body?.cancel();return {estado:res.status===429?'limite_provedor':res.status===402?'bloqueio_financeiro':res.status===401||res.status===403?'acesso_negado':'falha_provedor'};}
  const leitor=res.body?.getReader();if(!leitor)return {estado:'custo_nao_confirmado'};
  let tamanho=0,s='';const dec=new TextDecoder();
  try{while(true){const {done,value}=await leitor.read();if(done)break;tamanho+=value.byteLength;if(tamanho>65536){await leitor.cancel();return {estado:'custo_nao_confirmado'};}s+=dec.decode(value,{stream:true});}s+=dec.decode();}
  finally{leitor.releaseLock();}
  let d;try{d=JSON.parse(s);}catch{return {estado:'custo_nao_confirmado'};}
  if(d?.usage?.cost!==0)return {estado:'custo_nao_confirmado'};
  if(d.model!==MODELO_OR&&d.model!==MODELO_OR.replace(':free',''))return {estado:'modelo_nao_confirmado'};
  return {estado:'ok',texto:d?.choices?.length===1&&!d.choices[0]?.message?.tool_calls?.length?d.choices[0]?.message?.content:null};
 }catch{return {estado:'falha_provedor'};}
}
export class CampanhaAI{
 constructor(sql,env){this.sql=sql;this.env=env;}
 iniciar(id){const t=TABELAS[id];this.sql.exec('CREATE TABLE IF NOT EXISTS '+t+' (id INTEGER PRIMARY KEY CHECK(id=1), horario INTEGER NOT NULL, estado TEXT NOT NULL)');return t;}
 statusProvedor(id,agora=Date.now()){
  const t=this.iniciar(id),row=this.sql.exec('SELECT horario,estado FROM '+t+' WHERE id=1').toArray()[0];
  const estado=id==='gemini'?statusGemini(this.env,agora):id==='groq'?statusGroq(this.env,agora):(id==='cloudflare'?cfLivre(this.env):orLivre(this.env))?'disponivel':'configuracao_ou_plano_pendente';
  return {provedor:id,estado:estado!=='disponivel'?estado:row&&row.horario>agora-DIA?'intervalo_minimo':'disponivel',ultimaTentativa:row?new Date(row.horario).toISOString():null,ultimoResultado:row?.estado??null,proximaPermitida:row?new Date(row.horario+DIA).toISOString():null};
 }
 status(){return resposta({publicar:false,provedores:['cloudflare','openrouter','groq','gemini'].map(id=>this.statusProvedor(id))});}
 async executar(modo,agora=Date.now(),transport=fetch){
  if(!origemCampanha(this.env,PREVIEW))return resposta({estado:'desativado'},403);
  const dados=amostra(agora);
  if(['simulado','simulado_groq','simulado_gemini'].includes(modo)){
   const sim=(id,responder)=>({id,disponivel:()=> 'disponivel',reservar:()=>true,responder,finalizar:()=>{}});
   const sucesso=async()=>({estado:'ok',texto:JSON.stringify({id:dados.candidatos[0].id,angulo:'economia'})});
   const provedores=[sim('cloudflare',async()=>({estado:'limite_provedor'})),sim('openrouter',modo!=='simulado'?async()=>({estado:'limite_provedor'}):sucesso)];
   if(modo!=='simulado')provedores.push(sim('groq',modo==='simulado_gemini'?async()=>({estado:'limite_provedor'}):sucesso));
   if(modo==='simulado_gemini')provedores.push(sim('gemini',sucesso));
   return resposta(await orquestrar({modo,dados,provedores}));
  }
  if(modo!=='real')return resposta({estado:'modo_invalido'},400);
  const provedores=['cloudflare','openrouter','groq','gemini'].map(id=>{
   const t=this.iniciar(id);
   return {id,disponivel:()=>this.statusProvedor(id,agora).estado,
    reservar:()=>this.sql.exec("INSERT INTO "+t+" VALUES(1,?,'iniciado') ON CONFLICT(id) DO UPDATE SET horario=excluded.horario,estado='iniciado' WHERE "+t+".horario<=? RETURNING horario",agora,agora-DIA).toArray().length===1,
    responder:p=>id==='cloudflare'?chamadaCF(this.env,p):id==='openrouter'?chamadaOR(this.env,p,transport):id==='groq'?chamadaGroq(this.env,p,transport):chamadaGemini(this.env,p,transport),
    finalizar:estado=>this.sql.exec('UPDATE '+t+' SET estado=? WHERE id=1 AND horario=?',estado,agora)};
  });
  return resposta(await orquestrar({provedores,dados,modo}));
 }
}
