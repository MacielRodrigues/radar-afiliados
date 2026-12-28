import {falhaHTTP,classificarExcecao} from './diagnostico-provedor.mjs';
// Terceiro provedor. Não ativa por padrão; plano Free da organização deve ser verificado
// e confirmado com prazo curto. Nunca solicita cartão, upgrade ou fallback pago.
export const MODELO_GROQ='openai/gpt-oss-20b';
const ORIGEM='https://ia-etapa1-v1-5-0-radar-afiliados.rmaciel277.workers.dev';
const chaveValida=e=>typeof e.RADAR_GROQ_API_KEY==='string'&&/^gsk_[A-Za-z0-9_-]{20,256}$/.test(e.RADAR_GROQ_API_KEY);
// Somente metadados booleanos para o painel administrativo; nunca retorna a chave.
export function preparoGroq(e,agora=Date.now()){
 const expiracao=Date.parse(e.RADAR_IA_GROQ_FREE_ATE);
 return {modelo:MODELO_GROQ,preview:e.PUBLICAR==='false'&&e.RADAR_IA_PREVIEW_ORIGIN===ORIGEM,ativado:e.RADAR_IA_GROQ_TESTE==='true',planoFreeConfirmado:e.RADAR_IA_GROQ_PLANO_FREE==='true'&&Number.isFinite(expiracao)&&expiracao>agora,credencialConfigurada:chaveValida(e),validadePlano:Number.isFinite(expiracao)&&expiracao>agora?new Date(expiracao).toISOString():null};
}
export function statusGroq(e,agora=Date.now()){
 if(e.PUBLICAR!=='false'||e.RADAR_IA_PREVIEW_ORIGIN!==ORIGEM||e.RADAR_IA_GROQ_TESTE!=='true')return 'desativado';
 if(e.RADAR_IA_GROQ_PLANO_FREE!=='true'||!(Date.parse(e.RADAR_IA_GROQ_FREE_ATE)>agora))return 'plano_nao_confirmado';
 if(!chaveValida(e))return 'credencial_pendente';
 return 'disponivel';
}
export async function chamadaGroq(e,p,transport=fetch){
 const estado=statusGroq(e);
 if(estado!=='disponivel')return {estado};
 if(typeof p!=='string'||p.length>3500)return {estado:'entrada_invalida'};
 try{
  const res=await transport('https://api.groq.com/openai/v1/chat/completions',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+e.RADAR_GROQ_API_KEY},
   body:JSON.stringify({model:MODELO_GROQ,messages:[{role:'user',content:p}],max_completion_tokens:512,reasoning_effort:'low',response_format:{type:'json_object'},temperature:0,stream:false})
  });
  if(!res.ok)return falhaHTTP(res);
  const leitor=res.body?.getReader();if(!leitor)return {estado:'resposta_invalida'};
  let bytes=0,s='';const dec=new TextDecoder();
  try{while(true){const {done,value}=await leitor.read();if(done)break;bytes+=value.byteLength;if(bytes>65536){await leitor.cancel();return {estado:'resposta_invalida'};}s+=dec.decode(value,{stream:true});}s+=dec.decode();}
  finally{leitor.releaseLock();}
  const d=JSON.parse(s);
  if(d?.model!==MODELO_GROQ)return {estado:'modelo_nao_confirmado'};
  const m=d?.choices?.length===1?d.choices[0]?.message:null;
  return {estado:'ok',texto:m&&!m.tool_calls?.length?m.content:null};
 }catch(e){return {estado:classificarExcecao(e)};}
}
