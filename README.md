# Radar Afiliados 1.7.0

O Worker usa o cron de 30 minutos e um Durable Object SQLite no plano gratuito da Cloudflare, sujeito às cotas do plano. O deploy com wrangler.jsonc aplica a migração. Preserve TELEGRAM_BOT_TOKEN. O painel usa o primeiro segredo definido entre RADAR_ADMIN, Radar_admin_key e RADAR_ADMIN_KEY. Se nenhum existir, cadastre RADAR_ADMIN como segredo aleatório longo na Cloudflare. Use somente HTTPS. Mantenha PUBLICAR em false durante a validação.

1. Execute `node teste.mjs` com Node 24. O teste usa SQLite em memória e substitui a rede.
2. Após implantar, confira /api/status e /api/teste-telegram. No painel, informe a chave e consulte o modo. Cadastre um exemplo fictício com https://example.invalid/teste e horário atual. Repita para conferir a rejeição. Atualize após o próximo cron e verifique o estado simulada e a ausência de mensagem.
3. Só depois de validar e autorizar o canal, altere PUBLICAR em vars da raiz do wrangler.jsonc para a string true e implante novamente. Isso habilita entregas reais para novos cadastros individuais confirmados e validados. Confira o modo antes de cadastrar. Volte a false e implante novamente para interromper envios futuros. Ofertas vencidas processadas com envio desligado ficam simuladas definitivamente.

Informe manualmente o link completo gerado pelo programa de afiliados. Não há coleta de ofertas nem validação de comissão. Cada URL HTTPS normalizada é aceita uma única vez, inclusive após simulação ou falha. URLs diferentes do mesmo produto são distintas. O catálogo original não entra na fila automaticamente.

O cron processa uma oferta vencida por execução. Erros 429 permitem até três tentativas respeitando a espera do Telegram. Outros erros 4xx encerram o envio. Em caso de resultado incerto, confira o canal e o histórico antes de qualquer intervenção. Não há repetição automática nesses casos.

## Mercado Livre em simulação

Use o [programa oficial](https://www.mercadolivre.com.br/l/escolha-produtos-para-recomendar) para escolher os itens e gerar links em sua conta. Cole até 30 linhas no formato `nome | preço anterior | preço atual | link curto meli.la | comissão (%) | nota | imagem opcional`. A análise roda no navegador. O percentual é arredondado para baixo e usa os valores informados, sem consultar o histórico do vendedor. O filtro de domínio não confirma a comissão ou a titularidade do link.

O lote usa a fila existente com intervalo de 30 minutos e envio real bloqueado por item. O horário indica quando a oferta fica disponível para o cron. O processamento pode demorar se houver outras ofertas. Cada link agendado fica reservado no histórico mesmo após a simulação. Em caso de interrupção, consulte o histórico antes de repetir o lote. Não use a chave de produção na prévia.

Cole uma mensagem do app ou um link meli.la para preparar um rascunho local. Informe os preços e, se desejar, a comissão percentual. O código de busca aparece no rascunho. A estimativa é privada e não entra no lote. O lote recebe somente nome, preços e link. A leitura não abre o link nem valida o produto ou o vínculo de afiliado.

## Operação da versão 1.4

O cron verifica a fila a cada meia hora. Das 7h às 22h30 de Brasília (UTC−3), reserva no máximo uma oferta por janela, inclusive simulações e novas tentativas. O limite é de 32 por dia. A pausa persiste e impede novas reservas, sem cancelar um envio em andamento. Retomar mantém os itens pendentes. Confira preços e disponibilidade antes de retomar. O histórico lista o último estado de cada oferta em páginas de 50, sem apagar registros existentes.

A seleção do lote usa os mínimos de 20% de desconto, nota 4,5 e 5% de comissão, ajustáveis no painel. Para aceitar linhas antigas sem comissão ou nota, zere os mínimos correspondentes. A maior porcentagem de desconto vem primeiro. O desempate considera ganho estimado e depois nota. O cadastro individual não usa esses filtros.

Imagem opcional informada por URL HTTPS de subdomínio mlstatic.com. Use somente material autorizado. O painel permite visualizar a imagem antes da inclusão. Quando o envio estiver habilitado, o cadastro individual com imagem usará sendPhoto com legenda. O lote do Mercado Livre permanece exclusivo para simulação. Sem verificação automática de estoque, comissão ou expiração.

## Importação local 1.5

Cole texto ou abra um .txt UTF-8 de até 45 KB. Cada mensagem deve conter um link meli.la. Use uma linha com --- entre mensagens. Clique em Ler lote de mensagens para mesclar até 30 ofertas com o lote local. A leitura não agenda nada. Campos reconhecidos no exemplo fictício abaixo.

    Produto: Fone de exemplo
    De R$ 199,90 por R$ 139,90
    Nota: 4,8
    Comissão: 9%
    https://meli.la/ExemploFicticio

Com apenas link e código, complete o produto e os preços no formulário individual. Confira os valores extraídos. A leitura é baseada em padrões de texto e não consulta a loja. A imagem opcional de mlstatic.com é carregada ao visualizar o rascunho. Links repetidos não são adicionados novamente pelo importador.

## Descoberta por categoria (1.6)

A [API de mais vendidos](https://developers.mercadolivre.com.br/pt_br/escolha-tipo-de-servico/mais-vendidos-no-mercado-livre) requer acesso autorizado. A participação no programa de afiliados não garante essa permissão. Confirme elegibilidade, custos e permissões no portal de desenvolvedores antes de ativar. A busca fica desligada sem categoria e autorização. Apenas o administrador pode configurar ou consultar /api/catalogo.

Para um teste pontual use MELI_ACCESS_TOKEN como secret. Para operação contínua, use uma aplicação autorizada com acesso offline próprio e os secrets MELI_CLIENT_ID, MELI_CLIENT_SECRET e MELI_REFRESH_TOKEN. Siga o [OAuth oficial](https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao). Não cole esses valores no chat, código ou painel. Nunca compartilhe o mesmo refresh token entre ambientes ou aplicativos. Também é possível usar o fluxo do painel descrito abaixo, sem preencher MELI_REFRESH_TOKEN. O modo contínuo tem prioridade e troca o token inicial no primeiro uso. Os tokens rotativos ficam no SQLite privado do Durable Object da fila, fora das respostas do painel. Ao reautorizar, substitua o refresh token e incremente MELI_AUTH_VERSION. Desligar a busca limpa as sugestões, sem revogar o acesso junto ao Mercado Livre.

Salve uma categoria brasileira válida no painel. A cada seis horas o cron verifica o ranking dos 20 mais vendidos e tenta obter até cinco sugestões únicas. As consultas manuais têm intervalo mínimo de um minuto. O botão de pausa bloqueia novas consultas. Os dados da última coleta bem-sucedida são mantidos se a próxima consulta falhar. Não há coleta em segundo plano garantida em prévias da Cloudflare. Preços, fotos e estoque podem estar ausentes. Confira os dados na loja, gere seu link na Central de Afiliados e confirme se corresponde ao produto. Nenhuma sugestão entra automaticamente na fila.

## Operação segura da versão 1.7

1. Mantenha PUBLICAR em false. Use um ambiente com domínio HTTPS estável. Confira no painel o endereço de retorno, que termina em /oauth/callback. Prévia por commit muda de endereço. Nunca use segredos da produção nela.
2. Para autorizar pelo painel, registre o endereço de retorno exato no aplicativo oficial do Mercado Livre e habilite PKCE, acesso offline e permissões de leitura necessárias. Configure MELI_CLIENT_ID e MELI_CLIENT_SECRET como segredos no Worker e MELI_REDIRECT_URI com o endereço completo. Entre no painel com a chave administrativa, abra Conexões, escolha Conectar Mercado Livre e conclua a autorização diretamente no site oficial. O estado e o cookie da operação expiram em dez minutos. A chave administrativa deve ser informada novamente ao voltar. O acesso à API depende de aprovação e permissões da plataforma.
3. Escolha uma categoria e consulte sugestões. O painel não cria links de afiliado nem valida a atribuição de comissão. Gere o link oficial na sua própria conta. Confira a correspondência entre o produto, o código do anúncio (não o ID do catálogo), o preço e o link. Para montar uma oferta, cole o compartilhamento, confira os valores e use Revisar no agendamento individual.
4. Para testar foto e legenda, crie um canal privado separado e adicione o bot como administrador com permissão para publicar. Configure TELEGRAM_TEST_CHAT_ID como segredo do ambiente de testes. O botão do painel exige confirmação e envia apenas o cartão fixo sem produto. Não há teste real automático. O canal de divulgação e canais com nome público são recusados.
5. A publicação individual exige link curto meli.la, confirmação do operador, ID do anúncio MLB, preço em reais e conexão com a API. O Worker exige status active, quantidade positiva e preço em BRL igual ao informado antes de solicitar a entrega. Falha de consulta ou divergência marca a oferta para revisão. Corrigir e reagendar preserva o link e registra o preço, a data e o motivo anteriores. A conferência de preço não cobre cupons, frete ou ofertas personalizadas. Valores podem mudar depois da consulta.
6. Não habilite envios sem ter verificado a conta, as regras de divulgação, a atribuição de comissões e o canal de destino. O lote permanece restrito a simulação. Testes de fila reservam os links no histórico. Use exemplos fictícios.
