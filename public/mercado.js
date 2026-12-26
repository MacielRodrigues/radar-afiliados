function centavos(valor) {
  const limpo = valor.replace(/^R\$\s*/, '');
  if (!/^(?:\d{1,8}|\d{1,3}(?:\.\d{3}){1,2})(?:,\d{1,2})?$/.test(limpo)) return 0;
  return Math.round(Number(limpo.replaceAll('.', '').replace(',', '.')) * 100);
}

export function linkML(link) {
  return typeof link === 'string' && /^https:\/\/meli\.la\/[a-zA-Z0-9_-]{1,128}$/.test(link);
}

const moeda = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export function selecionar(texto, minimo, inicio, filtros={nota:0, taxa:0}) {
  if (!Number.isInteger(minimo) || minimo < 0 || minimo > 99 || !Number.isFinite(inicio))
    throw Error('Confira o desconto mínimo e o horário inicial.');
  const linhas = texto.trim().split(/\r?\n/);
  if (!texto.trim() || linhas.length > 30) throw Error('Informe de 1 a 30 linhas.');
  const itens = [], avisos = [], vistos = new Set();
  linhas.forEach((linha,i)=>{
    const campos = linha.split('|').map(v=>v.trim());
    const [nome,antes='',agora='',link,taxa='',nota='',foto=''] = campos;
    const de=centavos(antes), por=centavos(agora);
    const aviso = msg=>avisos.push('Linha '+(i+1)+' · '+msg);
    if (campos.length<4 || campos.length>7 || !nome || nome.length>120 || !linkML(link))
      return aviso('Confira o nome e o link curto https://meli.la/…');
    if (!por || por>=de) return aviso('Confira os preços em reais, com vírgula nos centavos.');
    const desconto=Math.floor(100*(de-por)/de);
    if (desconto<minimo) return aviso('Abaixo do desconto mínimo.');
    const numero = v => !v ? 0 : /^\d{1,3}([.,]\d{1,2})?$/.test(v) ? Number(v.replace(',','.')) : NaN;
    const estrelas=numero(nota), comissao=numero(taxa);
    if (!fotoValida(foto) || !(estrelas<=5) || !(comissao<=100))
      return aviso('Confira nota, comissão e imagem HTTPS de mlstatic.com.');
    if (!(estrelas>=filtros.nota && comissao>=filtros.taxa))
      return aviso('Nota ou comissão ausente ou abaixo do mínimo.');
    if (vistos.has(link)) return aviso('Link repetido.');
    vistos.add(link);
    const titulo=nome+' • De '+moeda.format(de/100)+' por '+moeda.format(por/100)+' • '+desconto+'% OFF';
    itens.push({titulo,link,desconto,foto,estrelas,comissao,ganho:Math.round(por*Math.round(comissao*100)/10000)});
  });
  itens.sort((a,b)=>b.desconto-a.desconto || b.ganho-a.ganho || b.estrelas-a.estrelas);
  let horario = proximaJanela(inicio);
  for (const item of itens) {
    item.horario = new Date(horario).toISOString();
    horario = proximaJanela(horario + intervalo);
  }
  return {itens,avisos};
}

export function lerCompartilhamento(texto) {
  const urls = texto.match(/https?:\/\/\S+/gi) || [];
  const links=urls.filter(linkML);
  if (urls.filter(fotoValida).length>1 || urls.some(u=>!fotoValida(u) && !linkML(u)))
    throw Error('Use apenas um link meli.la e, opcionalmente, uma imagem de mlstatic.com.');
  const codigos = texto.replace(/https?:\/\/\S+/gi,'').match(/\b[A-Z0-9]{6}-[A-Z0-9]{4}\b/g) || [];
  if (links.length !== 1 || codigos.length > 1)
    throw Error('Cole o compartilhamento de um produto por vez com um único link https://meli.la/…');
  return {link:links[0], codigo:codigos[0] || ''};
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

export const intervalo = 1800000;
export function proximaJanela(ms) {
  const slot = Math.ceil(ms / intervalo) * intervalo;
  const hora = new Date(slot - 3*3600000).getUTCHours();
  if (hora >= 7 && hora < 23) return slot;
  const dia = Math.floor((slot - 3*3600000)/86400000);
  return (dia + Number(hora>=23))*86400000 + 10*3600000;
}

export function fotoValida(url) {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol==='https:' && !u.username && !u.password && !u.port &&
      u.hostname.endsWith('.mlstatic.com') && url.length<=1024;
  } catch {return false;}
}

// Apenas valores explícitos. Preço parcelado e porcentagem OFF não indicam comissão.
export function extrairOferta(texto) {
  const {link,codigo}=lerCompartilhamento(texto);
  const corpo=texto.replace(/\b\d+\s*x\s*de\s*R\$\s*[\d.,]+/gi,'').replace(/https?:\/\/\S+/gi,'').replace(/[*~_]/g,'').replace(/\r/g,'');
  function unico(regex) {
    const opcoes=[...new Set(Array.from(corpo.matchAll(regex),m=>m[1].trim()))];
    return opcoes.length===1 ? opcoes[0] : '';
  }
  const produto=unico(/^\s*(?:produto|nome|item)\s*:\s*([^\n|]{1,120})$/gim);
  const antes=unico(/\b(?:de|preço anterior)\s*:?\s*R\$\s*([\d.,]+)(?![\d.,])/gi);
  const agora=unico(/\b(?:por|agora|preço atual|à vista)\s*:?\s*R\$\s*([\d.,]+)(?![\d.,])/gi);
  const taxa=unico(/\b(?:comissão|ganhos?(?: extras?)?)\s*:?\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*%/gi);
  const nota=unico(/(?:\bnota|\bavaliação|[★⭐])\s*:?\s*([0-5](?:[.,]\d{1,2})?)(?![\d.,])/gi);
  const foto=(texto.match(/https?:\/\/\S+/gi)||[]).find(fotoValida)||'';
  return {link,codigo,produto,antes,agora,taxa,nota,foto};
}

export function importarMensagens(texto) {
  const blocos=texto.trim().split(/^[ \t]*---+[ \t]*\r?$/m);
  if(!texto.trim() || blocos.length>30) throw Error('Use de 1 a 30 mensagens separadas por --- em uma linha.');
  const linhas=[], avisos=[], vistos=new Set();
  blocos.forEach((bloco,i)=>{
    try {
      const o=extrairOferta(bloco);
      if(vistos.has(o.link)) throw Error('Link repetido.');
      const {linha}=preparar(bloco,o.produto,o.antes,o.agora,o.taxa);
      if(o.nota && Number(o.nota.replace(',','.'))>5) throw Error('Confira a nota.');
      vistos.add(o.link);
      linhas.push([linha,o.taxa,o.nota,o.foto].join(' | '));
    } catch(e) { avisos.push('Mensagem '+(i+1)+' · '+e.message); }
  });
  return {linhas,avisos};
}
