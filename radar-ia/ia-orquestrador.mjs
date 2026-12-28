// Etapa 1: núcleo isolado. Nenhum adaptador de rede ou publicação é incluído.
export const AGENTES = Object.freeze(['pesquisa','estrategia','design','producao','divulgacao','analise']);
export const CANDIDATOS = Object.freeze(['groq','gemini','openrouter','cloudflare','mistral','sambanova']);
const canal = new Set(['telegram','instagram','whatsapp','facebook','tiktok','site']);
const texto = (v,n) => typeof v === 'string' && v.trim().length>0 && v.length<=n && !/[\x00-\x1f]/.test(v);
const inteiro = (v,min,max) => Number.isSafeInteger(v)&&v>=min&&v<=max;
export function validarOferta(o, agora=Date.now()){
  if(!o || !texto(o.titulo,180) || !texto(o.link,350) || !inteiro(o.validade,agora+1,agora+7*86400000)) throw Error('Oferta inválida ou vencida');
  const u=new URL(o.link);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!['meli.la','s.shopee.com.br','shope.ee'].includes(u.hostname)||!/^\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) throw Error('Link oficial curto necessário');
  return Object.freeze({titulo:o.titulo.trim(),link:u.href,validade:o.validade});
}
export class Cotas {
  constructor(db){this.db=db;db.exec('CREATE TABLE IF NOT EXISTS radar_ia_cotas(dia TEXT, provedor TEXT, usadas INTEGER NOT NULL, PRIMARY KEY(dia,provedor))');}
  reservar(dia, provedor, limite){
    if(!CANDIDATOS.includes(provedor)||!inteiro(limite,1,1000)||!/^\d{4}-\d{2}-\d{2}$/.test(dia))return false;
    return this.db.prepare('INSERT INTO radar_ia_cotas VALUES(?,?,1) ON CONFLICT(dia,provedor) DO UPDATE SET usadas=usadas+1 WHERE usadas<? RETURNING usadas').get(dia,provedor,limite)!==undefined;
  }
}
// O transporte injetado é exclusivamente simulado. A integração real exige outra etapa:
// conferir cota e modelo gratuito, credencial e trava de cobrança para cada provedor.
export async function rotearSimulacao({agente,provedores=[],cotas,entrada,agora=Date.now(),maxTentativas=2,validar}){
  if(!AGENTES.includes(agente)||!inteiro(maxTentativas,1,3)||typeof validar!=='function')throw Error('Configuração inválida');
  const tentativas=[]; const vistos=new Set();
  const dia=new Date(agora).toISOString().slice(0,10);
  for(const p of provedores){
    if(tentativas.length>=maxTentativas)break;
    if(!p||vistos.has(p.id)||!CANDIDATOS.includes(p.id)||p.modo!=='simulado'||p.custo!==0||p.habilitado!==true||typeof p.responder!=='function'||!inteiro(p.limite,1,1000))continue;
    vistos.add(p.id);
    if(!cotas.reservar(dia,p.id,p.limite))continue;
    let timer;
    try{
      const result=await Promise.race([Promise.resolve().then(()=>p.responder({agente,entrada})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('tempo')),1500)})]);
      if(!validar(result))throw Error('resposta inválida');
      tentativas.push({provedor:p.id,estado:'ok'});
      return {estado:'simulado',resultado:result,tentativas};
    }catch{tentativas.push({provedor:p.id,estado:'falha'});}
    finally{clearTimeout(timer);}
  }
  return {estado:'indisponivel',resultado:null,tentativas};
}
// Plano determinístico de seis funções, sem inventar atributos da oferta.
// Não gera vídeo/imagem nem verifica comissão, estoque ou preço em tempo real.
export function planoOrganico({oferta,canais,metricas},agora=Date.now()){
  const o=validarOferta(oferta,agora);
  if(!Array.isArray(canais)||!canais.length||canais.some(x=>!canal.has(x)))throw Error('Canais inválidos');
  const destinos=[...new Set(canais)];
  const legenda='#Publicidade | '+o.titulo+' — confira preço e disponibilidade: '+o.link;
  const acessos=metricas?.acessos;
  return {modo:'rascunho',publicar:false,custoIA:0,agentes:[
    {id:'pesquisa',estado:'revisao_manual',dados:o,pendencias:['confirmar origem, preço, estoque e atribuição']},
    {id:'estrategia',estado:'rascunho',canais:destinos},
    {id:'design',estado:'rascunho',formato:'1080x1920',orientacao:'usar apenas foto autorizada e confirmada do produto'},
    {id:'producao',estado:'rascunho',legenda,roteiro:['Apresente o produto','Mostre sua finalidade sem promessas','Convide a conferir a oferta']},
    {id:'divulgacao',estado:'aguarda_autorizacao',destinos,legenda},
    {id:'analise',estado:'rascunho',acessos:inteiro(acessos,0,Number.MAX_SAFE_INTEGER)?acessos:null,nota:'Acessos agregados não são vendas nem clientes únicos'}
  ]};
}
