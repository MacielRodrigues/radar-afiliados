# Radar Afiliados 1.3.1

O Worker usa o cron existente de 15 minutos e um Durable Object SQLite no plano gratuito da Cloudflare, sujeito às cotas do plano. O deploy com wrangler.jsonc aplica a migração. Preserve TELEGRAM_BOT_TOKEN. O painel usa o primeiro segredo definido entre RADAR_ADMIN, Radar_admin_key e RADAR_ADMIN_KEY. Se nenhum existir, cadastre RADAR_ADMIN como segredo aleatório longo na Cloudflare. Use somente HTTPS. Mantenha PUBLICAR em false durante a validação.

1. Execute `node teste.mjs` com Node 24. O teste usa SQLite em memória e substitui a rede.
2. Após implantar, confira /api/status e /api/teste-telegram. No painel, informe a chave e consulte o modo. Cadastre um exemplo fictício com https://example.invalid/teste e horário atual. Repita para conferir a rejeição. Atualize após o próximo cron e verifique o estado simulada e a ausência de mensagem.
3. Só depois de validar e autorizar o canal, altere PUBLICAR em vars da raiz do wrangler.jsonc para a string true e implante novamente. Isso habilita entregas reais para novos cadastros. Confira o modo antes de cadastrar. Volte a false e implante novamente para interromper envios futuros. Ofertas vencidas processadas com envio desligado ficam simuladas e só podem voltar à fila por reagendamento explícito.

Informe manualmente o link completo gerado pelo programa de afiliados. Não há coleta de ofertas nem validação de comissão. Cada URL HTTPS normalizada é cadastrada uma única vez. Ofertas simuladas, canceladas ou com falha confirmada podem ser reagendadas pelo histórico; ofertas publicadas ou incertas permanecem bloqueadas contra duplicação. Ofertas pendentes podem ser canceladas. O painel exige confirmação explícita quando estiver em modo real e o servidor rejeita mudança de modo entre consulta e cadastro. URLs diferentes do mesmo produto são distintas. O catálogo original não entra na fila automaticamente.

O cron processa uma oferta vencida por execução. Erros 429 permitem até três tentativas respeitando a espera do Telegram. Outros erros 4xx encerram o envio. Em caso de resultado incerto, confira o canal e o histórico antes de qualquer intervenção. Não há repetição automática nesses casos.

## Diagnóstico real único

A versão 1.2.2 envia uma única mensagem de diagnóstico no canal configurado na próxima execução do cron, mesmo com PUBLICAR=false. A reserva é persistente e não há repetição automática, inclusive se o resultado for incerto. Consulte /api/teste-real-status para distinguir pendente, iniciado, enviado, falhou e incerta. Nenhuma oferta será ativada por este teste.


## Cadastro em lote de links oficiais (v1.3.0)

O Mercado Livre não disponibiliza API oficial de afiliados. Gere links no portal autorizado e cole até 20 linhas no painel, no formato título | link. A fila valida os domínios do Mercado Livre, ignora duplicados, agenda no intervalo informado (mínimo 15 minutos) e expira pendências quando chegar a validade informada. O título, preço e atribuição de comissão não são verificados automaticamente; confirme antes de cadastrar. A validade deve ser posterior ao último horário de agenda e de até sete dias. O cadastro real requer confirmação explícita. Não altera o modo PUBLICAR nem o diagnóstico único já realizado. O envio opera no cron de 15 minutos, sujeito a atrasos e fila anterior.


## Lançamento comercial de 26/12/2026

O operador vinculou o canal público Radar Ofertas Brasil ao perfil de afiliado e autorizou os três links oficiais do lote inaugural. PUBLICAR foi ativado na configuração de produção (preview continua em teste). O próximo cron cadastra o lote uma única vez, se dentro da janela de 26/12, com 30 minutos entre horários e validade no fim do dia de Brasília. A fila não reabre links duplicados ou cancelados e pode atrasar os envios para preservar o intervalo mínimo. Consulte /api/lote-comercial-status para acompanhar estados sem expor a chave do painel. O diagnóstico aprovado não é mais executado pelo cron. A coleta e geração de novos links continuam manuais.
