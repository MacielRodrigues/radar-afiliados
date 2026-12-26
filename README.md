# Radar Afiliados 1.3.0

O Worker usa o cron existente de 15 minutos e um Durable Object SQLite no plano gratuito da Cloudflare, sujeito às cotas do plano. O deploy com wrangler.jsonc aplica a migração. Preserve TELEGRAM_BOT_TOKEN. O painel usa o primeiro segredo definido entre RADAR_ADMIN, Radar_admin_key e RADAR_ADMIN_KEY. Se nenhum existir, cadastre RADAR_ADMIN como segredo aleatório longo na Cloudflare. Use somente HTTPS. Mantenha PUBLICAR em false durante a validação.

1. Execute `node teste.mjs` com Node 24. O teste usa SQLite em memória e substitui a rede.
2. Após implantar, confira /api/status e /api/teste-telegram. No painel, informe a chave e consulte o modo. Cadastre um exemplo fictício com https://example.invalid/teste e horário atual. Repita para conferir a rejeição. Atualize após o próximo cron e verifique o estado simulada e a ausência de mensagem.
3. Só depois de validar e autorizar o canal, altere PUBLICAR em vars da raiz do wrangler.jsonc para a string true e implante novamente. Isso habilita entregas reais para novos cadastros. Confira o modo antes de cadastrar. Volte a false e implante novamente para interromper envios futuros. Ofertas vencidas processadas com envio desligado ficam simuladas definitivamente.

Informe manualmente o link completo gerado pelo programa de afiliados. Não há coleta de ofertas nem validação de comissão. Cada URL HTTPS normalizada é aceita uma única vez, inclusive após simulação ou falha. URLs diferentes do mesmo produto são distintas. O catálogo original não entra na fila automaticamente.

O cron processa uma oferta vencida por execução. Erros 429 permitem até três tentativas respeitando a espera do Telegram. Outros erros 4xx encerram o envio. Em caso de resultado incerto, confira o canal e o histórico antes de qualquer intervenção. Não há repetição automática nesses casos.

## Mercado Livre em simulação

Use o [programa oficial](https://www.mercadolivre.com.br/l/escolha-produtos-para-recomendar) para escolher os itens e gerar links em sua conta. Cole até 30 linhas no formato `nome | preço anterior | preço atual | link curto meli.la`. A análise roda no navegador. O percentual é arredondado para baixo e usa os valores informados, sem consultar o histórico do vendedor. O filtro de domínio não confirma a comissão ou a titularidade do link.

O lote usa a fila existente com intervalo de 15 minutos e envio real bloqueado por item. O horário indica quando a oferta fica disponível para o cron. O processamento pode demorar se houver outras ofertas. Cada link agendado fica reservado no histórico mesmo após a simulação. Em caso de interrupção, consulte o histórico antes de repetir o lote. Não use a chave de produção na prévia.

Cole uma mensagem do app ou um link meli.la para preparar um rascunho local. Informe os preços e, se desejar, a comissão percentual. O código de busca aparece no rascunho. A estimativa é privada e não entra no lote. O lote recebe somente nome, preços e link. A leitura não abre o link nem valida o produto ou o vínculo de afiliado.
