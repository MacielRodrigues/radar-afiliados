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

## Segurança v1.4.6 — revisão, sem ativação em produção

- MFA opcional do painel administrativo: chave atual + TOTP (aplicativo autenticador, seis dígitos, SHA-1, período 30 s). Configurar somente depois de cadastrar e conferir o autenticador do operador. O código é aceito uma vez (reserva atômica no Durable Object); a sessão assinada dura 10 minutos, exige também a chave administrativa e fica apenas na memória da página. Rotação da chave ou da semente invalida as sessões. A página pública e o cron não exigem MFA; nenhuma flag de publicação ou credencial existente foi alterada.
- Sem `RADAR_MFA_SECRET` e sem `RADAR_MFA_REQUIRED=true`, o painel segue usando a chave anterior. Configurar uma semente Base32 de 32 caracteres (20 bytes aleatórios) **como segredo privado** do ambiente correto habilita MFA; se a exigência estiver ativa e a semente estiver ausente/inválida, o acesso administrativo falha de forma segura. O painel solicita novamente o código ao expirar, ou após recarregar. O endpoint POST `/api/admin/sessao` aceita a chave no header Authorization e o código em X-Radar-Code; após autenticação, usar X-Radar-Session nas rotas administrativas. Não colocar nenhum desses valores em URL, logs, repositório ou chat.
- Ativação recomendada: garantir acesso de recuperação à conta Cloudflare/GitHub, cadastrar uma semente aleatória em autenticador no aparelho do operador (nunca usar exemplos de teste) e em um segredo da **prévia**, verificar chave incorreta, código incorreto, acesso válido, expiração e recuperação. Só então repetir para produção com uma semente exclusiva, conferir o acesso e definir `RADAR_MFA_REQUIRED=true` para garantir falha segura caso o segredo desapareça. Guardar recuperação em local privado. A MFA do painel não habilita automaticamente a MFA das contas Cloudflare, GitHub ou TikTok; o titular precisa configurar e guardar os meios de recuperação nas próprias contas.
- Aviso de privacidade em `/privacidade.html`, em revisão: descreve os dados realmente tratados, os destinos, a finalidade e limites da retenção. Contato público confirmado pelo operador. O titular deve confirmar a identificação, revisar retenção e política de backups e validar os termos antes de considerar o aviso definitivo ou enviá-lo para aprovação TikTok. Não afirmar conformidade legal nem que a autorização TikTok foi aprovada.
- Testes: `node teste-mfa.mjs` e todos os `teste*.mjs` com Node 24. Os testes antigos agora incluem o binding simulado do limitador e URLs permitidas; não relaxam os controles em produção. Nenhuma mensagem real é publicada durante os testes.

## Preparação assistida v1.4.7 (prévia)

No painel autenticado, Reposição de ofertas > Selecionar e preparar ofertas recebe de 1 a 100 linhas de links curtos oficiais do Mercado Livre já gerados pelo operador. Formato: título | link; opcionalmente, acrescente ID MLB | preço | preço original | comissão (%) | avaliação | vendidos. Linhas com métricas completas e disponibilidade conferida na última hora passam pelo seletor existente; linhas sem métricas exigem revisão manual. O histórico é consultado para bloquear links iguais, incluindo variantes com barra final; IDs MLB repetidos no mesmo lote são descartados. A identidade do produto não é confirmada pelo destino, e IDs históricos de produtos não estão disponíveis na fila anterior. A recomendação sugere até a meta de seis ofertas, respeitando validade, janela de 24h e horários já ocupados. A transferência preenche apenas um rascunho; a publicação exige o fluxo de confirmação existente. O endpoint protegido POST /api/reposicao/preparar não grava na fila, não verifica destino, estoque ou atribuição e não acessa marketplaces. Não há novas credenciais, flags, crons ou integração externa. Testes: node teste-preparacao.mjs e node teste-mfa.mjs.

## Diagnóstico de execução v1.4.8 (prévia)
O painel de fila autenticado mostra a última execução do cron existente, início, fim, último ciclo sem exceções e alerta de execução ausente há mais de 40 minutos ou interrompida há mais de 3 minutos. Uma única linha local guarda o último ciclo, sem token, IP, texto de erros externos ou dados de clientes. Não cria cron, chamada externa, postagem ou notificação. As contagens nas últimas 24 horas refletem o estado atual dos registros atualizados nesse período; não são contadores de vendas nem garantia de entrega. Um ciclo concluído sem exceções não confirma sucesso de cada integração (que pode tratar falhas internamente). O diagnóstico aparece na atualização manual já existente e fica protegido pela chave e MFA. Teste: node teste-operacao.mjs.

## Desempenho das campanhas v1.4.9 (prévia)
O Radar Divulgação acrescenta acessos agregados por dia de Brasília e origem, agrupamento por canal, janela móvel de sete datas incluindo hoje, comparação com sete datas anteriores somente após cobertura suficiente e detalhe diário. A medição começa na implantação; nenhum acesso acumulado antigo é redistribuído artificialmente. Totais anteriores e oito URLs de campanha existentes são preservados. O convite dentro do catálogo agora utiliza a origem própria /r/catalogo-telegram, separada de divulgações em sites; o destino permanece o mesmo canal do Telegram. Não altera links de afiliado, não usa cookies, IPs ou identificadores de pessoas, não confirma inscrição ou venda e não publica mensagens. Registros diários anteriores a 90 dias são descartados nas atualizações; totais acumulados permanecem. Teste: node teste-desempenho.mjs.

Correção de validação da v1.4.9: o painel de divulgação atende à rota canônica /divulgacao e preserva /divulgacao.html, sem redirecionar o operador para uma rota bloqueada. Ambas recebem os mesmos cabeçalhos de segurança. Teste: node teste-rotas-painel.mjs.

Revisão adicional: a página Radar Divulgação agora é servida diretamente pelo Worker, sem depender do binding de assets ou redirecionamentos; as três variações de rota são aceitas com os mesmos cabeçalhos de segurança. O teste compara o HTML integral com public/divulgacao.html e simula indisponibilidade dos assets. /api/status identifica esta revisão com revisao=painel-direto.


## Rascunhos com foto v1.4.10 (prévia)
A nova área autenticada Rascunhos de ofertas guarda até 100 rascunhos em uma tabela separada da fila. Permite editar, excluir, importar até 20 por lote e visualizar a legenda e foto. O link curto oficial Mercado Livre e a URL HTTPS da foto principal no CDN http2.mlstatic.com são informados pelo operador; não há extração automática, verificação de correspondência, estoque, preço ou garantia de entrega. A foto precisa ser confirmada manualmente antes do agendamento. O formato usa #Publicidade, preço anterior riscado e preço atual em negrito na legenda do Telegram; o tamanho e cores dependem do aplicativo. O envio usa sendPhoto no canal existente, sem fallback automático se houver resultado incerto. Ofertas antigas continuam usando sendMessage. Aprovação exige confirmação, modo correspondente, revisão atual dos itens, fotos confirmadas, datas futuras, validade de até sete dias, intervalo de 15 minutos e links sem duplicidade; a transação é integral. Simulações nunca enviam. Nenhuma credencial, integração, flag, cron ou destino foi alterado. API /api/rascunhos usa a mesma chave, MFA, rate limit e cache-control. Teste: node teste-rascunhos.mjs (SQLite local, Telegram simulado). A validação real em prévia e a implantação em produção não fazem parte dos testes locais.

## Vitrine pública v1.4.11 (prévia — captação gratuita, etapa 2)

A rota existente /ofertas permanece somente leitura, exibindo até 50 publicações reais recentes e válidas. Os cartões aproveitam somente foto e dados revisados da publicação v1.4.10, quando correspondem ao mesmo título/link; registros antigos ou inválidos continuam visíveis sem preço ou foto inventados. A informação de preço, desconto e avaliação é da publicação, não monitoramento ao vivo. Busca por título, loja ou categoria (sem acentos), categorias inferidas pelo título, layout responsivo e compartilhamento manual do URL canônico. Preserva os links de afiliado originais, o convite rastreado /r/catalogo-telegram e o link do blog. SEO básico: título, descrição, canonical, Open Graph; prévias, resultados filtrados e respostas de erro recebem noindex. Não há envio, gravação, nova credencial, integração, cron ou migração. Testes: node teste-catalogo.mjs, node teste-catalogo-vitrine.mjs, node teste-rascunhos.mjs. Os itens fictícios dos testes não são inseridos no ambiente publicado.

## SEO v1.4.12 (prévia — captação gratuita, etapa 3)

Preparação para o Google Search Console, sem chave privada, DNS, API ou contratação. A validação de propriedade por metatag pública fica pendente de autorização e implantação separada. /robots.txt aponta para /sitemap.xml no domínio oficial; o sitemap lista exclusivamente /ofertas. As rotas de painel, configuração, privacidade e APIs não ganham permissão de indexação; respostas não pertencentes ao catálogo incluem noindex. Robots desestimula rastreamento de APIs e redirecionamentos de campanha, mas não é autenticação; o MFA e o controle de acesso continuam inalterados. Prévia não oferece sitemap e impede rastreamento via robots. A indexação, posição no Google e cliques não são garantidos. Nenhum cron, envio, oferta, banco ou configuração de integração alterado. Teste: node teste-seo.mjs.

## Kit de divulgação orgânica v1.4.13 (prévia — etapa 4)

Evolui o painel Radar Divulgação existente, sem duplicar campanhas. Mantém as oito campanhas públicas originais, o convite interno do catálogo, seus destinos e dados agregados; adiciona /r/catalogo-tiktok e /r/catalogo-facebook com destino /ofertas. Os novos acessos entram na medição por canal existente, sem registrar pessoas únicas nem confirmar vendas. A área de campanhas oferece texto completo e curto identificados como publicidade, link rastreável, arte quadrada (1080x1080) e, para WhatsApp, Instagram e TikTok, arte vertical (1080x1920). Instagram e TikTok também recebem roteiro de 15 s para gravação manual, sem produção/envio de vídeo. As artes não inventam preço, desconto ou estoque. A legenda/link deve ser usada em local permitido pela plataforma; uma prévia não deve ser divulgada. Não ativa publicação social, WhatsApp, TikTok Shop, API, redes, parcerias, cron ou automação de mensagens. Sem alteração na fila, integrações, credenciais, consentimento, limites de postagem ou base de dados. Testes: node teste-social.mjs (canvas simulado), node teste-divulgacao.mjs, node teste-desempenho.mjs, node teste-rotas-painel.mjs.

## v1.4.14 — candidata de produção: WhatsApp manual (29/12/2026)
Porta apenas a escolha de aplicativo validada pelo operador no celular à base main v1.4.13, sem mesclar a branch de homologação v1.5.15 nem substituir seu trabalho. Reaproveita o catálogo publicado (até 50 ofertas válidas), mantém o link original de afiliado, preço registrado quando revisado e aviso comercial. No painel autenticado, o operador escolhe a oferta, revisa a legenda, abre o WhatsApp comum ou Business pelo direcionamento Android, ou usa seletor/cópia. O grupo é selecionado manualmente e o envio exige confirmação no aplicativo. Fotos existentes são acessadas manualmente; artes genéricas e campanhas existentes permanecem. Não há controle de entrega, deduplicação de envios manuais, confirmação de comissão, consulta de estoque em tempo real nem rastreamento individual adicional nesta base. O estúdio avançado de vídeos/locução v1.5.15 permanece preservado na homologação; não é implantado por esta atualização isolada. Ambiente que não seja a origem oficial desativa os novos compartilhamentos externos.
A API existente /api/divulgacao conserva autenticação/MFA e cache-control, adiciona somente a projeção de ofertas públicas já publicadas e válidas; falha dessa projeção não desativa as campanhas. Nenhum cron, flag, binding, segredo, tabela/migração, canal ou fluxo Telegram é alterado. Sem deploy, cobrança ou publicação. Testes: node --test teste-whatsapp-producao.mjs; regressão local: node --test teste*.mjs. Antes da implantação, confirmar main e ambiente oficial, preservar variáveis/segredos existentes e obter autorização específica.

### v1.4.15 — candidata: Estúdio de ofertas no aparelho (29/12/2026)

Base: main v1.4.14, commit 61e0626c9b3ced86c03954f248cfdbcad6021cd9. Reaproveita somente o estúdio de materiais da homologação v1.5.15; não incorpora seu Worker isolado, banco, financeiro, rastreamento adicional ou provedores de IA. Não publicar nem ativar automaticamente a candidata.

- O estúdio usa o seletor de ofertas do WhatsApp já autenticado, somente publicações válidas do catálogo; mantém a legenda com o URL original e a divulgação de comissão.
- Gera PNG 1080×1080 e 1080×1920 e tenta gravar vídeo vertical 720×1280 (12 s, MP4/WebM conforme suporte) no próprio navegador. A foto local é opcional e deve ser autorizada. A geração depende de Canvas, MediaRecorder e dos codecs locais. Não usa serviço externo.
- Roteiro automático conservador. A voz pt-BR instalada é somente para ouvir; não promete naturalidade, voz neural ou exportação automática dessa voz. Áudio autorizado local de até 11,5 s e 12 MB pode ser incorporado ao vídeo. Escolha explicitamente o reuso genérico; consultas/credenciais novas descartam os arquivos. Nenhum arquivo é enviado.
- Preview identifica materiais com marca NÃO PUBLICAR; mantém o compartilhamento externo bloqueado. Não há novas rotas, nem chamadas de publicação ou serviços de IA. Permissão CSP exclusivamente `media-src blob:` no painel para reprodução do vídeo local. Configuração Wrangler, fila, MFA, flags, cron, outras integrações e links não mudam.
- Verificação executada: `node --test teste-*.mjs teste.mjs` (inclui os testes novos do estúdio; Canvas, navegador, MediaRecorder e AudioContext simulados). 
- Verificação real pendente: `node verificar-materiais-navegador.mjs`, requer Playwright, Chromium, FFprobe e FFmpeg locais. A tentativa não iniciou o Chromium: o wrapper existe, mas o binário do navegador está ausente. O teste reproduzível intercepta toda rede, usa dados fictícios, verifica dimensões de PNG, faixas de vídeo e áudio decodificadas. Não foi validado em Android real. Não considerar o estúdio homologado em produção antes da verificação.
- Próximo passo: testar geração e reprodução no navegador/Android, com dados fictícios e sem envio, e solicitar autorização específica antes de promover a candidata.

### v1.4.16 — candidata: anúncios com destaque de foto e preço

Base: v1.4.15 (073f85c316769f6e135cc17f37e1469f2ba413ea), validada no Android em modo fictício. Mantém geração local de PNG e vídeo, seleção autenticada, links, compartilhamento manual e gravação de áudio aprovado. Nada em produção.

- Novo layout de artes quadradas e verticais: título, fotografia íntegra (sem recorte), preço registrado, CTA, transparência comercial. Vídeos de 12 s usam leve movimento da imagem e transição do CTA, sem ocultar informações essenciais.
- Preço somente quando o campo revisado contém um valor monetário inequívoco. Desconto somente se a redução inteira conservadora coincide com o informado e preço anterior válido. Valores condicionais, parcelados, cupom ou divergência não são simplificados. Não consulta preço ao vivo: revisar na loja antes de publicar.
- Foto original: ação explícita e confirmação de autorização do operador. URL rigorosamente limitada ao CDN oficial já usado pelo catálogo, CORS anônimo e referrer ausente, sem proxy. Se a loja bloquear o acesso, utilizar arquivo local autorizado. CSP só acrescenta img-src do host oficial nesse painel. Nenhuma foto/áudio local é enviado.
- Roteiros mais curtos e conversados; seleção de vozes instaladas pt-BR e três ritmos de prévia. Nenhuma voz online é chamada. A voz nativa continua sendo prévia, não exportação de voz neural automática. O vídeo aceita gravação autorizada local. Naturalidade depende do motor instalado e precisa de avaliação auditiva.
- Preferência por H.264 quando suportado; MP4/WebM de reserva segundo navegador, sem garantia de aceitação em todas as redes.
- Configuração, flags, cron, banco e segurança de autenticação preservados. Não publicar nem promover sem autorização.

## Candidata isolada — locução neural offline
Reaproveita o estúdio v1.4.16 e o exportador local preservado na homologação.
Novo pedido de voz JSON sem credenciais, com validade e indicação de prévia.
O novo utilitário radar_voz.py usa Piper instalado localmente (sem downloads
automáticos) e FFmpeg, com três ritmos, verificação de duração e WAV pronto
para importar no estúdio. Não há síntese neural direta no navegador Android.
Nenhuma alteração de cron, Workers, flags, fila, Telegram, Shopee ou WhatsApp.
Ver midia-local/README.md. Sem deploy; teste de modelo neural real pendente.

## Candidata Android Radar Voz 0.3 — salvamento verificado (01/01/2027)

Continua a branch Android 0.2, sem promover main. Corrige a confirmação
prematura de salvamento: o app verifica a saída por releitura integral e
o estúdio recusa arquivos vazios/incompletos com diagnóstico específico.
O roteiro pode ser aberto no Radar Voz (Android) ou no Piper (computador);
voz local escolhida, escuta, validação e importação continuam sem custo
de serviço. Veja android-voz/README.md para testes e limitações.
Nenhum deploy ou publicação; Android real e APK da nova candidata pendentes.
