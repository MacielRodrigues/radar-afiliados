// Gemini Developer API. Somente prévia com projeto Free confirmado e sem faturamento.
// Apenas dados fictícios, pois o nível gratuito pode usar entradas para melhoria do produto.
export const MODELO_GEMINI='gemini-3.1-flash-lite';
const ORIGEM='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const chaveValida=e=>typeof e.RADAR_GEMINI_API_KEY==='string'&&/^(?:AQ\.[A-Za-z0-9_-]{20,512}|[A-Za-z0-9_-]{30,512})$/.test(e.RADAR_GEMINI_API_KEY);
export function statusGemini(e,agora=Date.now()){
 if(e.PUBLICAR!=='false'||e.RADAR_IA_PREVIEW_ORIGIN!==ORIGEM||e.RADAR_IA_GEMINI_TESTE!=='true')return 'desativado';
 if(e.RADAR_IA_GEMINI_PLANO_FREE!=='true'||!(Date.parse(e.RADAR_IA_GEMINI_FREE_ATE)>agora))return 'plano_nao_confirmado';
 if(!chaveValida(e))return 'credencial_pendente';
 return 'disponivel';
}
export async function chamadaGemini(e,p,transport=fetch){
 const estado=statusGemini(e);
 if(estado!=='disponivel')return {estado};
 if(typeof p!=='string'||p.length>3500)return {estado:'entrada_invalida'};
 try{
  const res=await transport('https://generativelanguage.googleapis.com/v1beta/models/'+MODELO_GEMINI+':generateContent',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{'Content-Type':'application/json','x-goog-api-key':e.RADAR_GEMINI_API_KEY},
   body:JSON.stringify({contents:[{role:'user',parts:[{text:p}]}],generationConfig:{candidateCount:1,maxOutputTokens:512,temperature:0,responseMimeType:'application/json',thinkingConfig:{thinkingLevel:'MINIMAL'},responseSchema:{type:'OBJECT',properties:{id:{type:'STRING',enum:['DEMO_A','DEMO_B']},angulo:{type:'STRING',enum:['economia','praticidade','comparacao']}},required:['id','angulo']}}})
  });
  if(!res.ok){await res.body?.cancel();return {estado:res.status===429?'limite_provedor':res.status===402?'bloqueio_financeiro':res.status===401||res.status===403?'acesso_negado':'falha_provedor'};}
  const leitor=res.body?.getReader();if(!leitor)return {estado:'resposta_invalida'};
  let bytes=0,s='';const dec=new TextDecoder();
  try{while(true){const {done,value}=await leitor.read();if(done)break;bytes+=value.byteLength;if(bytes>65536){await leitor.cancel();return {estado:'resposta_invalida'};}s+=dec.decode(value,{stream:true});}s+=dec.decode();}
  finally{leitor.releaseLock();}
  const d=JSON.parse(s);
  if(d?.modelVersion!==MODELO_GEMINI&&!/^gemini-3\.1-flash-lite-\d{3}$/.test(d?.modelVersion??''))return {estado:'modelo_nao_confirmado'};
  const c=d?.candidates?.length===1?d.candidates[0]:null;
  if(c?.finishReason!=='STOP'||!Array.isArray(c.content?.parts))return {estado:'resposta_invalida'};
  const parts=c.content.parts.filter(x=>!x?.thought);
  if(parts.length!==1||typeof parts[0]?.text!=='string'||parts[0].functionCall)return {estado:'resposta_invalida'};
  return {estado:'ok',texto:parts[0].text};
 }catch{return {estado:'falha_provedor'};}
}
