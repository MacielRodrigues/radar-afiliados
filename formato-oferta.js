// Texto simples para manter a prévia original do Telegram e evitar injeção de marcação.
export function formatarOferta(item){
  return '🛒 RADAR OFERTAS BRASIL\n\n'+item.titulo+'\n\n👉 Confira a oferta:\n'+item.link+
    '\n\n⚠️ Preço e disponibilidade podem mudar.\nLink de afiliado • Posso receber comissão.';
}
