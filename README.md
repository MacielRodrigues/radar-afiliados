# Radar Afiliados 1.4.3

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


## Integração Shopee (preparação v1.3.2)

O módulo shopee.js está desativado por padrão em produção e preview. Não executa consultas no cron, não gera links e não publica produtos. Após a aprovação como afiliado e a liberação da Open API, conferir a documentação do portal do afiliado do Brasil antes de habilitar. Cadastre SHOPEE_APP_ID e SHOPEE_APP_SECRET exclusivamente como segredos Cloudflare (nunca no GitHub ou no chat). A configuração SHOPEE_ENABLED deve permanecer false até autorização para testar. O endpoint autenticado GET /api/shopee/status verifica somente configuração; POST /api/shopee/teste, com a chave do painel, tenta uma consulta limitada a um produto apenas quando habilitado. Rodar node teste-shopee.mjs com Node 24; as respostas são simuladas e não fazem chamadas externas. Mercado Livre e seus agendamentos permanecem ativos.


## Seleção de ofertas (v1.3.3, simulação)

O módulo selecao.js recebe produtos normalizados de um futuro coletor, sem chamar nenhuma API, gerar links ou inserir ofertas na fila. Requer dados verificados há no máximo uma hora, validade futura (até sete dias), disponibilidade, desconto real calculado a partir dos preços informados de pelo menos 10%, avaliação >= 4, pelo menos 20 vendidos e comissão positiva. Pontuação: desconto 35%, popularidade 25%, avaliação 15%, comissão 25%. Critérios provisórios, ajustáveis após dados reais. Deduplica por provedor e ID e aceita IDs já publicados fornecidos pelo chamador; a integração ao histórico persistente ainda não foi implementada. POST /api/selecao/preview (chave do painel, JSON com itens, limit opcional e jaPublicados opcional) é apenas uma simulação autenticada; não confia nesses dados para publicar. O contrato real do coletor depende da API aprovada. Execute node teste-selecao.mjs para testes locais sem rede.


## Captação Shopee (v1.3.4, preparação)

POST /api/shopee/captacao exige a chave do painel e as duas flags SHOPEE_ENABLED e SHOPEE_CAPTACAO_ENABLED em true, além das credenciais. Ambas ficam false em produção e preview. O coletor consulta no máximo duas páginas de vinte produtos; remove IDs repetidos, inválidos e ofertas fora do período; retorna somente candidatos para validação. Interrompe em erros ou limite, sem novas tentativas. Não roda no cron, não insere na fila e não altera os três links do Mercado Livre. Os nomes de campos do GraphQL são provisórios: confirmar o contrato brasileiro com a documentação autenticada antes de ativar. Preços, taxa de comissão e desconto retornados são campos informados pela API, sem conversão presumida. Não há comprovação de estoque, preço anterior ou atribuição do link. Por isso, não entram no seletor de publicação até esses dados serem validados. Execute node teste-captacao.mjs para testes com rede substituída.


## Geração de links Shopee (v1.3.5, preparação)

POST /api/shopee/link exige chave administrativa e JSON com o campo produto (URL direta de produto Shopee Brasil). A geração só acontece com SHOPEE_ENABLED e SHOPEE_LINKS_ENABLED em true e credenciais presentes; ambas ficam false por padrão. O módulo links-shopee.js prepara o contrato provisório generateShortLink, assina a consulta, envia uma única chamada e aceita exclusivamente links curtos HTTPS nos domínios permitidos. Sub IDs reservados: radar e telegram. Não segue redirecionamentos, não usa links comuns como fallback, não tenta novamente em erro e não publica nem registra na fila. O contrato GraphQL e os domínios retornados devem ser verificados na documentação autenticada do Brasil. Um link retornado ainda requer validação de destino e atribuição; não prova comissão nem autorização de divulgação. Rodar node teste-links-shopee.mjs para validar o módulo em ambiente simulado. Depois da aprovação, testar um único produto em modo prévia antes de ligar automação.


## Fluxo integrado (v1.3.6, prévia)

GET /api/shopee/fluxo (chave do painel) lê o resumo da última execução e a contagem de produtos por estado; POST inicia uma prévia apenas com as quatro flags SHOPEE_ENABLED, SHOPEE_CAPTACAO_ENABLED, SHOPEE_LINKS_ENABLED e SHOPEE_FLUXO_ENABLED ligadas e credenciais presentes. A rede fica desativada por padrão. O Durable Object reserva uma execução por hora, busca até 40 candidatos, prioriza avaliação e vendas com presença de desconto/comissão informados (sem presumir suas unidades), compara o ID com a URL, bloqueia produtos previamente reservados e gera até um link por ciclo. Resultados e reservas persistem separadamente da fila comercial. Não há chamadas adicionais em caso de erro ou envio incerto. A regra de classificação completa de selecao.js depende de preço anterior, disponibilidade e unidades verificados e não pode ser aplicada à resposta ainda não validada. O fluxo não grava na fila de publicação nem roda no cron: são bloqueios intencionais até validação do contrato, estoque, atribuição do link e autorização de publicação Shopee. Limite de três chamadas de API por prévia integrada, não abrangendo endpoints de diagnóstico manual. Teste node teste-fluxo-shopee.mjs usa banco em memória e rede simulada. Nenhuma alteração à agenda Mercado Livre.


## Radar Divulgação (v1.4.0)

Painel /divulgacao.html protegido para leitura de dados pela chave administrativa. Cinco campanhas de rascunho para Telegram, WhatsApp Status, Instagram, Facebook e site próprio, com textos e links /r/<campanha> para o canal público do operador. Cada GET redireciona exclusivamente para https://t.me/radarofertasbrasil277 e incrementa um contador agregado — sem armazenar IP, cookies ou identificadores de visitantes na aplicação. Contagens incluem robôs e prévias; não medem pessoas únicas, conversões ou inscritos. O painel oferece cópia de texto e URL e criação local de imagem promocional. Não busca grupos nem contatos, não envia DMs e não publica em redes não integradas. Para parcerias Telegram somente, o adaptador do cron usa lista explícita de IDs de canais/grupos que autorizaram divulgação (DIVULGACAO_TELEGRAM_CHAT_IDS como segredo, até dez), excluindo o canal de ofertas original; DIVULGACAO_BASE_URL deve ser a origem HTTPS do Worker; DIVULGACAO_PUBLICAR precisa ser true. Por padrão false em produção e preview. Máximo uma publicação por dia global e uma por destino, com reserva persistente e sem repetição de falhas ou resultado incerto. Nenhum ID externo autorizado foi cadastrado nesta versão. WhatsApp, Instagram, Facebook e site têm apenas conteúdo preparado, não automação de postagem. O cron de ofertas existente continua independente. Teste node teste-divulgacao.mjs com SQLite e transporte simulado.


## Monitor de inscritos e formato de ofertas (v1.4.1)

MONITOR_INSCRITOS=true na produção e false em preview. O cron existente consulta o getChatMemberCount da API Telegram apenas uma vez por data de Brasília, com o token e ID do próprio canal já autorizado. A reserva fica persistente; falha não é repetida no mesmo dia. Painel Radar Divulgação mostra a última contagem válida, variação desde a amostra anterior e até 14 registros válidos; guarda até 90 dias, sem dados pessoais de inscritos. Não infere origem das inscrições pelos cliques. Nenhum envio é necessário. Novas mensagens da fila usam formato melhorado com nome do canal, título original, link e avisos de variação de preço e comissão; preservam a prévia do Telegram e não inventam valores/descontos. Não altera os itens já publicados nem reabre registros. Teste node teste-monitor.mjs com SQLite e rede simulada.


## Catálogo público de ofertas (v1.4.2)

A página /ofertas é renderizada a cada visita diretamente a partir do histórico existente, sem login, chamadas a marketplaces ou envios ao Telegram. Mostra até 50 publicações reais, não vencidas, apenas com links curtos HTTPS dos domínios oficiais autorizados (meli.la, s.shopee.com.br e shope.ee). Itens sem validade explícita são exibidos por até 24 horas após a publicação; isso não confirma estoque, preço ou comissão. Não mostra simulações, agenda, falhas, diagnósticos, chaves ou dados privados. O catálogo não interfere no cron nem no modo PUBLICAR. O convite para o Telegram usa a campanha site-proprio existente. Não há contagem de compradores ou inscrições atribuídas à página. Teste: node teste-catalogo.mjs.


## Reposição e campanhas de catálogo (v1.4.3)

O painel principal mostra um diagnóstico somente leitura da fila comercial autenticada: ofertas reais agendadas com validade útil, próximas 24 horas (inclui atrasadas), agenda atrasada, pendências sem validade útil, simulações e próxima agenda. Meta operacional inicial de seis ofertas em 24 horas, não garantia de publicação. O botão abre o cadastro em lote existente; links oficiais e confirmação continuam obrigatórios. Três campanhas manuais com acesso agregado levam ao catálogo público (/ofertas) por links próprios de WhatsApp, Instagram e site. Não alteram os cinco links anteriores, os destinos autorizados, o cron, as flags nem publicam mensagens. Métricas representam acessos, não clientes únicos. Testes: node teste-reposicao.mjs e node teste-divulgacao.mjs.
