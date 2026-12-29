// Entrada exclusiva para homologação. Nunca usar na branch main.
import base,{Fila as FilaBase} from './worker.js';

export const flagsIsoladas=Object.freeze({
  PUBLICAR:'false',DIVULGACAO_PUBLICAR:'false',MONITOR_INSCRITOS:'false',
  SHOPEE_ENABLED:'false',SHOPEE_CAPTACAO_ENABLED:'false',
  SHOPEE_LINKS_ENABLED:'false',SHOPEE_FLUXO_ENABLED:'false',
  RADAR_IA_OPENROUTER_TESTE:'false',RADAR_IA_CLOUDFLARE_TESTE:'false',
  RADAR_IA_GEMINI_TESTE:'false',RADAR_IA_GROQ_TESTE:'false',
  RADAR_IA_CAMPANHA_TESTE:'false',RADAR_MFA_REQUIRED:'true'
});
export function ambienteIsolado(raw){
  // Lista positiva. Mesmo segredos/bindings globais de produção são ignorados.
  return {...flagsIsoladas,FILA:raw.FILA,ASSETS:raw.ASSETS,RADAR_RATE_LIMIT:raw.RADAR_RATE_LIMIT,
    RADAR_ADMIN:raw.RADAR_ISOLADO_ADMIN,RADAR_MFA_SECRET:raw.RADAR_ISOLADO_MFA_SECRET};
}
export class Fila extends FilaBase{
  constructor(ctx,env){super(ctx,ambienteIsolado(env))}
}
export default {
  fetch(request,env){return base.fetch(request,ambienteIsolado(env))},
  async scheduled(){ /* Cron intencionalmente desativado, inclusive disparo acidental. */ }
};
