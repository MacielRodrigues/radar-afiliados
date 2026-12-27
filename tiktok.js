// Preparação isolada do TikTok Shop. Não autoriza contas, troca tokens nem chama APIs.
import {conferirAdmin} from "./seguranca.js";
const escopos = Object.freeze(['creator.affiliate.info','creator.showcase.read']);
const headers = Object.freeze({
  'Cache-Control':'no-store, max-age=0',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff'
});
export function statusTikTok(env) {
  return {
    estado:'aguardando_validacao',
    credenciaisConfiguradas: Boolean(env.TIKTOK_APP_KEY && env.TIKTOK_APP_SECRET),
    escoposSelecionados:[...escopos],
    autorizacaoAtiva:false,
    apiAtiva:false,
    publicacaoAtiva:false,
    proximoPasso:'Revisao de seguranca e privacidade, permissao de criador e contrato OAuth validado.'
  };
}
export async function rotaTikTok(request, env, chaveAdmin, identidadeVerificada=false) {
  const path = new URL(request.url).pathname;
  if (path === '/api/tiktok/status') {
    if (!identidadeVerificada && !(await conferirAdmin(request,chaveAdmin)))
      return new Response('Acesso negado.', {status:401,headers});
    if (request.method !== 'GET')
      return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
    return Response.json(statusTikTok(env),{headers});
  }
  if (path === '/api/tiktok/callback') {
    // Guard: enquanto a revisao estiver pendente, nao ler, refletir, persistir ou trocar
    // o codigo de autorizacao. Nenhuma flag de ambiente libera esta etapa.
    if (request.method !== 'GET')
      return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
    return new Response('Autorizacao TikTok ainda nao habilitada. Volte ao painel.',{
      status:503,headers:{...headers,'Content-Type':'text/plain; charset=utf-8','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}
    });
  }
  return new Response(null,{status:404,headers});
}
