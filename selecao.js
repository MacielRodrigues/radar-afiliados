// Seleção independente de plataforma, sem rede e sem publicar.
const MAX_IDADE = 60*60*1000;
const pesos = {desconto:0.35, popularidade:0.25, avaliacao:0.15, comissao:0.25};
const numero = (n,min,max)=>typeof n==='number' && Number.isFinite(n) && n>=min && n<=max;
const idValido = x=>typeof x==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(x);
const descontos = (preco,original)=>Math.max(0,Math.min(100,(original-preco)/original*100));

export function selecionarOfertas(itens,{agora=Date.now(),limit=10,jaPublicados=[]}={}) {
  if(!Array.isArray(itens) || itens.length>200 || !Number.isInteger(limit) || limit<1 || limit>20 ||
      !Array.isArray(jaPublicados) || jaPublicados.length>1000) throw new Error('Entrada inválida');
  const rejeitados={}, aprovados=new Map(), bloqueados=new Set(jaPublicados);
  const rejeitar=motivo=>{rejeitados[motivo]=(rejeitados[motivo]||0)+1;};
  for(const item of itens) {
    if(!item || !['shopee','mercadolivre'].includes(item.provedor) || !idValido(item.id) ||
        typeof item.titulo!=='string' || !item.titulo.trim() || item.titulo.length>240 ||
        !numero(item.preco,0.01,1e7) || !numero(item.precoOriginal,item.preco,1e7) ||
        !numero(item.comissao,0,100) || !numero(item.avaliacao,0,5) ||
        !numero(item.vendidos,0,1e9)) {rejeitar('dados_invalidos');continue;}
    const chave=item.provedor+':'+item.id;
    if(bloqueados.has(chave)) {rejeitar('ja_publicado');continue;}
    if(!numero(item.verificadoEm,agora-MAX_IDADE,agora) || !numero(item.validade,agora+1,agora+7*86400000)) {
      rejeitar('vencido_ou_desatualizado');continue;
    }
    if(item.disponivel!==true){rejeitar('indisponivel');continue;}
    const desconto=descontos(item.preco,item.precoOriginal);
    if(desconto<10-1e-8 || item.comissao<=0 || item.avaliacao<4 || item.vendidos<20){
      rejeitar('criterios_minimos');continue;
    }
    const score=100*(pesos.desconto*Math.min(desconto/50,1)+pesos.popularidade*Math.min(Math.log10(item.vendidos+1)/4,1)+
      pesos.avaliacao*(item.avaliacao/5)+pesos.comissao*Math.min(item.comissao/20,1));
    // Nenhum link de afiliado é criado ou presumido nesta etapa.
    const candidato={chave,provedor:item.provedor,id:item.id,titulo:item.titulo.trim(),preco:item.preco,
      desconto:Math.round(desconto*100)/100,comissao:item.comissao,avaliacao:item.avaliacao,vendidos:item.vendidos,
      validade:item.validade,verificadoEm:item.verificadoEm,pontuacao:Math.round(score*100)/100,
      estado:'aguarda_link_validado'};
    const anterior=aprovados.get(chave);
    if(anterior){
      rejeitar('duplicado');
      // Prioriza dados mais recentes em vez de desconto antigo.
      if(anterior.verificadoEm>=candidato.verificadoEm) continue;
    }
    aprovados.set(chave,candidato);
  }
  const ordenados=[...aprovados.values()].sort((a,b)=>b.pontuacao-a.pontuacao || a.chave.localeCompare(b.chave));
  return {modo:'simulacao',recebidos:itens.length,elegiveis:ordenados.length,rejeitados,selecionados:ordenados.slice(0,limit)};
}

// Prévia Shopee: não transforma preços, descontos ou taxas ainda não validados.
// Ordena pelas métricas de vendas e avaliação; não autoriza publicação.
export function priorizarPreviaShopee(itens,agora=Date.now()){
  return itens.filter(x=>x?.provedor==='shopee' && x.validade>agora && x.consultadoEm<=agora &&
    agora-x.consultadoEm<=MAX_IDADE && numero(x.avaliacao,4,5) && numero(x.vendidos,20,1e9) &&
    numero(x.taxaComissaoInformada,0.000001,100) && numero(x.descontoInformado,0.000001,100))
    .map(x=>({...x,pontuacaoPrevia:Math.round(100*(0.6*Math.min(Math.log10(x.vendidos+1)/4,1)+0.4*x.avaliacao/5))}))
    .sort((a,b)=>b.pontuacaoPrevia-a.pontuacaoPrevia || a.id.localeCompare(b.id));
}
