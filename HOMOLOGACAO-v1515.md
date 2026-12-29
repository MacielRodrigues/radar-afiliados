# Radar Afiliados — homologação isolada v1.5.15
Base: commit 33c47f641eb606b47287caa530bc8b95f57caf3a (financeiro-v1-5-15).
Data: 29/12/2026 (Brasília).

Esta configuração é exclusiva de homologação. Não mesclar esta branch na main e não rodar deploy de produção a partir dela. O arquivo wrangler.isolado.jsonc nomeia um Worker diferente, sem rotas públicas, cron, IA ou vínculos a outros Workers. Seus recursos devem ser criados e conferidos separadamente, somente se o operador autorizar uma homologação online e confirmar plano gratuito. Não executar deploy automático a partir deste roteiro. O arquivo worker-isolado.js ignora credenciais/flags herdadas; somente RADAR_ISOLADO_ADMIN e RADAR_ISOLADO_MFA_SECRET (inéditos e privados) podem autorizar o painel. MFA exigida; sem configuração, falha fechada. Nunca copiar segredos ou dados reais para o teste. Não configurar esses segredos no GitHub.

## Verificação concluída localmente
Node 24: node --test teste-isolamento-v1515.mjs — sete testes aprovados (inclui cinco subtestes, cenário agregado e guarda de configuração). Dois bancos SQLite em memória distintos, dados inventados, rede externa bloqueada durante o fluxo. Verificados: status e páginas, autenticação/cache, desativação dos provedores, bloqueio de agendamento real, independência dos bancos, cron simulado sem envio, financeiro em escopo teste, bloqueio de segredos herdados e cron da entrada isolada. Zero publicação real e zero chamada a provedor no cenário. Nenhuma alteração em worker.js ou em produção.

## Pendências
O teste não executa o runtime real do Cloudflare nem valida o navegador móvel. A configuração Wrangler foi conferida estaticamente, mas não executada. Validar plano/cotas, evitar integração automática da branch à produção, provisionar namespace separado e autenticação exclusiva; depois conferir status, catálogo, painel e materiais via HTTPS protegido no celular. Somente mediante autorização específica considerar implantação de funcionalidades na produção. Não misturar esta configuração de homologação com a produção.
