# Radar Afiliados 1.2.0

O Worker usa o cron existente de 15 minutos e um Durable Object SQLite no plano gratuito da Cloudflare, sujeito às cotas do plano. O deploy com wrangler.jsonc aplica a migração. Preserve TELEGRAM_BOT_TOKEN. O painel usa o primeiro segredo definido entre RADAR_ADMIN, Radar_admin_key e RADAR_ADMIN_KEY. Se nenhum existir, cadastre RADAR_ADMIN como segredo aleatório longo na Cloudflare. Use somente HTTPS. Mantenha PUBLICAR em false durante a validação.

1. Execute `node teste.mjs` com Node 24. O teste usa SQLite em memória e substitui a rede.
2. Após implantar, confira /api/status e /api/teste-telegram. No painel, informe a chave e consulte o modo. Cadastre um exemplo fictício com https://example.invalid/teste e horário atual. Repita para conferir a rejeição. Atualize após o próximo cron e verifique o estado simulada e a ausência de mensagem.
3. Só depois de validar e autorizar o canal, altere PUBLICAR em vars da raiz do wrangler.jsonc para a string true e implante novamente. Isso habilita entregas reais para novos cadastros. Confira o modo antes de cadastrar. Volte a false e implante novamente para interromper envios futuros. Ofertas vencidas processadas com envio desligado ficam simuladas definitivamente.

Informe manualmente o link completo gerado pelo programa de afiliados. Não há coleta de ofertas nem validação de comissão. Cada URL HTTPS normalizada é aceita uma única vez, inclusive após simulação ou falha. URLs diferentes do mesmo produto são distintas. O catálogo original não entra na fila automaticamente.

O cron processa uma oferta vencida por execução. Erros 429 permitem até três tentativas respeitando a espera do Telegram. Outros erros 4xx encerram o envio. Em caso de resultado incerto, confira o canal e o histórico antes de qualquer intervenção. Não há repetição automática nesses casos.
