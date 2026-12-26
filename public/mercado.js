function centavos(valor) {
  const limpo = valor.replace(/^R\$\s*/, '');
  if (!/^(?:\d{1,8}|\d{1,3}(?:\.\d{3}){1,2})(?:,\d{1,2})?$/.test(limpo)) return 0;
  return Math.round(Number(limpo.replaceAll('.', '').replace(',', '.')) * 100);
}

export function linkML(link) {
  return typeof link === 'string' && /^https:\/\/meli\.la\/[a-zA-Z0-9_-]{1,128}$/.test(link);
}

const moeda = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export function selecionar(texto, minimo, inicio) {
  if (!Number.isInteger(minimo) || minimo < 0 || minimo > 99 || !Number.isFinite(inicio))
    throw Error('Confira o desconto mínimo e o horário inicial.');
  const linhas = texto.trim().split(/\r?\n/);
  if (!texto.trim() || linhas.length > 30) throw Error('Informe de 1 a 30 linhas.');
  const itens = [], avisos = [], vistos = new Set();
  linhas.forEach((linha,i)=>{
    const campos = linha.split('|').map(v=>v.trim());
    const [nome,antes='',agora='',link] = campos;
    const de=centavos(antes), por=centavos(agora);
    const aviso = msg=>avisos.push('Linha '+(i+1)+' · '+msg);
    if (campos.length!==4 || !nome || nome.length>120 || !linkML(link))
      return aviso('Confira o nome e o link curto https://meli.la/…');
    if (!por || por>=de) return aviso('Confira os preços em reais, com vírgula nos centavos.');
    const desconto=Math.floor(100*(de-por)/de);
    if (desconto<minimo) return aviso('Abaixo do desconto mínimo.');
    if (vistos.has(link)) return aviso('Link repetido.');
    vistos.add(link);
    const titulo=nome+' • De '+moeda.format(de/100)+' por '+moeda.format(por/100)+' • '+desconto+'% OFF';
    itens.push({titulo,link,desconto});
  });
  itens.sort((a,b)=>b.desconto-a.desconto);
  itens.forEach((item,i)=>item.horario=new Date(inicio+i*900000).toISOString());
  return {itens,avisos};
}
