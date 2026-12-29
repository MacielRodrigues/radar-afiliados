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
// A amostra é fornecida apenas depois da autenticação da API de divulgação.
// Não existe no catálogo, na fila, no banco ou em endpoints de venda.
const ID_AMOSTRA=900000001;
const amostra=()=>({id:ID_AMOSTRA,titulo:'Produto fictício — demonstração de mídia',loja:'LOJA DE TESTE',categoria:'Homologação',validade:Date.now()+3600000});
const revisaoMidia=`
const areaTeste=document.createElement('section');
areaTeste.className='card';
areaTeste.innerHTML='<h2>Homologação: prévia da arte</h2><p>Produto fictício. Não publicar nem compartilhar.</p><button id="verArteTeste">Renderizar PNG de teste</button><p id="arteTesteStatus" role="status"></p><canvas id="arteTesteCanvas" hidden width="1080" height="1920" style="max-width:100%;height:auto"></canvas>';
el('estudioProduto').after(areaTeste);
el('verArteTeste').onclick=async()=>{
 const p=produtoAtual();
 const status=el('arteTesteStatus'),c=el('arteTesteCanvas');
 if(!p||p.id!==900000001){status.textContent='Consulte campanhas e selecione o produto fictício.';return}
 try{desenharProduto(c,p,null);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
 if(!blob||!blob.size)throw Error('PNG vazio');
 c.hidden=false;status.textContent='PNG gerado: '+c.width+' × '+c.height+' px; '+blob.size+' bytes.';
 }catch(e){status.textContent='Falha ao gerar PNG.';}
};
`;
export default {
  async fetch(request,env){
    const response=await base.fetch(request,ambienteIsolado(env));
    const path=new URL(request.url).pathname;
    if(request.method==='GET'&&path==='/api/divulgacao'&&response.ok){
      const data=await response.json();
      return Response.json({...data,materiais:[...(data.materiais||[]),amostra()]},{headers:response.headers});
    }
    if(request.method==='GET'&&['/divulgacao','/divulgacao/','/divulgacao.html'].includes(path)&&response.ok){
      const html=await response.text();
      const headers=new Headers(response.headers);
      headers.delete('content-length');headers.delete('etag');
      return new Response(html.replace('</script>',revisaoMidia+'\n</script>'),{status:response.status,headers});
    }
    return response;
  },
  async scheduled(){ /* Cron intencionalmente desativado, inclusive disparo acidental. */ }
};
