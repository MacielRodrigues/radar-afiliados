// Preparação do conector Open API da Shopee Brasil. Não executa chamadas sozinho.
const ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';
const TEST_QUERY = 'query { productOfferV2(limit:1) { nodes { itemId productName } } }';

export function statusShopee(env) {
  const configurado = /^\d{1,32}$/.test(String(env.SHOPEE_APP_ID || '')) &&
    typeof env.SHOPEE_APP_SECRET === 'string' && !!env.SHOPEE_APP_SECRET.trim();
  return {
    provedor:'Shopee', configurado, habilitado:env.SHOPEE_ENABLED==='true',
    estado:env.SHOPEE_ENABLED !== 'true' ? 'desativado' : configurado ? 'pronto_para_validar' : 'credenciais_pendentes'
  };
}

export async function assinarShopee(appId, secret, body, timestamp=Math.floor(Date.now()/1000)) {
  const assinatura = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(appId+String(timestamp)+body+secret));
  const hex = Array.from(new Uint8Array(assinatura),b=>b.toString(16).padStart(2,'0')).join('');
  return 'SHA256 Credential='+appId+', Timestamp='+timestamp+', Signature='+hex;
}

export async function testarShopee(env, enviar=fetch) {
  const status = statusShopee(env);
  if(status.estado !== 'pronto_para_validar') return {...status, chamada:false};
  const body=JSON.stringify({query:TEST_QUERY});
  try {
    const authorization=await assinarShopee(String(env.SHOPEE_APP_ID),env.SHOPEE_APP_SECRET,body);
    const r=await enviar(ENDPOINT,{
      method:'POST', headers:{'Content-Type':'application/json',Authorization:authorization},
      body, redirect:'error', signal:AbortSignal.timeout(10000)
    });
    if(!r.ok) return {provedor:'Shopee',estado:r.status===429?'limite':'erro_http',chamada:true,http:r.status};
    const json=await r.json();
    if(Array.isArray(json.errors) && json.errors.length){
      const code=Number(json.errors[0]?.extensions?.code);
      return {provedor:'Shopee',estado:'erro_api',chamada:true,codigo:Number.isSafeInteger(code)?code:null};
    }
    const nodes=json.data?.productOfferV2?.nodes;
    if(!Array.isArray(nodes)) return {provedor:'Shopee',estado:'resposta_invalida',chamada:true};
    return {provedor:'Shopee',estado:'conectado',chamada:true,resultado:Math.min(nodes.length,1)};
  }catch{
    // Não devolver corpo de erro, cabeçalhos, assinatura ou segredo.
    return {provedor:'Shopee',estado:'indisponivel',chamada:true};
  }
}
