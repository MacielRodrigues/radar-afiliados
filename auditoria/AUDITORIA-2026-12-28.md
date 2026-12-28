# Auditoria integrada Radar Afiliados — 28/12/2026

Escopo: somente leitura dos ambientes publicados e GitHub; uma nova prova integrada em SQLite em memória, com resposta Telegram fictícia. Sem deploy, mudança de senha/segredo, chamadas externas a marketplaces, provedores de IA ou Telegram, disparos, confirmação de compra ou mudanças no banco de produção.

## Versões e evidências

- Produção: GET público /api/status respondeu online, versão 1.4.13.
- Prévia online ia-etapa1-v1-5-0: GET público /api/status respondeu online, versão 1.5.8-preview. O painel anterior apresentava 401 administrativo; não houve nova tentativa de autenticação.
- GitHub: main em 1363e804b8f18eb71a0a84a6efeeac0a81f0ead3; branch midia-offline-v1-5-13 em cfdb90cc5beee0a31308b20264f886a00aff6d97. Comparação: 21 commits à frente, zero atrás. A árvore local anterior à auditoria é 0fb8141aab6ba456fd691611172d550912d8d342.
- Catálogo público de produção: cinco produtos do Mercado Livre, cinco categorias, imagens, preços registrados e links meli.la visíveis. Não clicamos nos links, não verificamos preço/estoque em tempo real, atribuição, vendas, fila privada ou inscrições atuais.
- Suíte anterior v1.5.13: 95 testes Node e 4 Python aprovados, incluindo MP4 real com sinal técnico de áudio (não fala). Não repetimos a suíte integral sem mudança funcional. Novo teste integrado: 1 aprovado (teste-auditoria-integrada.mjs).

## Fluxo novo validado (simulação)

Dados fornecidos → seleção/ranking → rascunho com foto → confirmação explícita → fila → envio Telegram fictício único → catálogo → link por indicação → clique agregado → materiais/kit → expiração. O teste bloqueia duplicata, tentativa de aprovação no modo incorreto, ausência de confirmação, painel sem credencial e clique de produto vencido. Preserva os contadores históricos após expiração. Uma única resposta simulada de Telegram, nenhuma rede real. Canvas do kit simulado; MP4 real separado já verificado na v1.5.13. Não comprova publicação ou comissão verdadeira.

## Matriz operacional

| Área | Produção / verificação | Último código / limite |
|---|---|---|
| Catálogo e links Mercado Livre | Vitrine online com 5 itens publicados e links oficiais | Compartilhamento por produto, indicadores e kit posteriores à produção |
| Captação e seleção | Entrada assistida e seleção implementadas; coleta autônoma ML não demonstrada | Seleção com dados fornecidos; não verifica automaticamente preço, estoque e atribuição |
| Shopee | Aprovação e acesso real não confirmados nesta auditoria | Fluxo preparado e testes simulados; desativado por configuração padrão; não agenda automaticamente |
| Telegram | Ofertas públicas registradas no catálogo; entrega atual não inspecionada | Fila/expiração/antiduplicidade/controle aprovados em simulação; não foi realizado envio |
| Instagram, WhatsApp, TikTok, Facebook, YouTube | Divulgação manual/externa, sem integração de postagem demonstrada | Campanhas prontas; não confundir preparar material com publicar |
| Captação orgânica | Convite catálogo/Telegram e compartilhamento geral existentes na produção | Indicações individuais, métricas produto/canal depois da v1.4.13, ainda não publicadas |
| Materiais | Kit genérico da produção, código mais recente inclui materiais específicos | PNG/roteiro/vídeo/locução testados localmente; MP4 real com áudio técnico; voz exportável e navegador/celular ainda não validados |
| IA | Nenhuma nova chamada ou validação de provedor | Gemini 503 e demais falhas anteriores; Groq aguardando resolução de acesso; não necessário para o fluxo básico |
| Vendas/comissões | Não verificadas | Contadores são acessos agregados, não compras/conversões/receita; falta integração ou conciliação oficial |
| Segurança | Sem reconfiguração de credenciais | MFA e controles existentes; validar em prévia com dados fictícios antes de atualizar produção |

## Riscos e ordem recomendada

P0 — preparar ambiente de teste isolado atualizado, com PUBLICAR=false, DIVULGACAO_PUBLICAR=false, MONITOR_INSCRITOS=false, cron/integrações desativados e armazenamento de teste independente. A configuração de produção do repositório define PUBLICAR=true, por isso NÃO mesclar/deployar automaticamente as 21 alterações. Validar funcionamento do painel, rotas, migrações aditivas, autenticação e teste mobile sem usar banco/segredos de produção. Depois pedir autorização específica para atualização em produção, preservando modo, fila e credenciais.

P1 — tornar a reposição útil no celular: verificar estoque/preço e prazo antes de recomendar/envio, garantir identidade de produto entre lotes além do link e impedir agendamento comercial sem validade. O seletor assistido deduplica por identidade dentro do lote e por link contra histórico; links regenerados do mesmo item podem escapar. O endpoint individual aceita oferta sem validade; o catálogo limita sua exibição, mas não impede envio futuro de item sem prazo. Não foi corrigido nesta revisão.

P1 — reconciliar as primeiras vendas/comissões pelo relatório oficial de afiliados; não interpretar 5 itens, cliques, prévias ou inscritos como receita. Uma abertura de link não foi feita nesta auditoria.

P2 — validar Kit de ofertas em um navegador real no celular; melhorar materiais por rascunho antes da primeira publicação, pois o módulo atual recebe apenas ofertas já publicadas na vitrine. Manter voz exportável como pendência opcional e não bloquear divulgação com imagens e legendas.

P2 — só então ampliar canais autorizados e investigar captação Shopee após confirmação de aprovação, plano, permissões e cotas. Manter IA fora do caminho crítico até confirmação de acessos e gratuidade.

Status: auditoria técnica concluída dentro do acesso disponível. Funcionamento integral do serviço em produção, métricas privadas, comissão, atualização de versão e ferramenta de voz real continuam pendentes.
