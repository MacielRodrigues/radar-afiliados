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

export function lerCompartilhamento(texto) {
  const urls = texto.match(/https?:\/\/\S+/gi) || [];
  const codigos = texto.replace(urls[0], '').match(/\b[A-Z0-9]{6}-[A-Z0-9]{4}\b/g) || [];
  if (urls.length !== 1 || !linkML(urls[0]) || codigos.length > 1)
    throw Error('Cole o compartilhamento de um produto por vez com um único link https://meli.la/…');
  return {link:urls[0], codigo:codigos[0] || ''};
}

export function preparar(texto,nome,antes,agora,taxa) {
  const {link,codigo}=lerCompartilhamento(texto);
  nome=nome.trim();
  if (!nome || nome.length>120 || /[|\r\n]/.test(nome)) throw Error('Confira o nome do produto.');
  const de=centavos(antes.trim()), por=centavos(agora.trim());
  if (!por || por>=de) throw Error('Informe os dois preços com vírgula nos centavos e confira o desconto.');
  const linha=[nome,antes.trim(),agora.trim(),link].join(' | ');
  const {itens}=selecionar(linha,0,0);
  if(!itens.length) throw Error('Confira os valores.');
  let ganho='';
  if(taxa.trim()){
    if(!/^\d{1,3}([,.]\d{1,2})?$/.test(taxa.trim())) throw Error('Confira o percentual de comissão.');
    const pontos=Math.round(Number(taxa.trim().replace(',','.'))*100);
    if(pontos>10000) throw Error('A comissão máxima é 100%.');
    ganho=moeda.format(Math.round(por*pontos/10000)/100);
  }
  const mensagem=[itens[0].titulo, codigo && 'Busque no Mercado Livre por '+codigo,
    'Link de afiliado • Posso receber comissão',link].filter(Boolean).join('\n');
  return {linha,mensagem,ganho};
}
