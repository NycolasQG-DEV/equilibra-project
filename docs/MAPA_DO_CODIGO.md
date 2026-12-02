# Mapa do código

Visão rápida da arquitetura atual do Equilibra. Para a proposta, limites e instrumentos, consulte [README](../README.md), [PRODUCT.md](../PRODUCT.md) e [SURVEY_METHODOLOGY.md](../SURVEY_METHODOLOGY.md).

## Visão geral

- **Interface:** React e TypeScript em `client/`, compilados pelo Vite.
- **API:** Node.js e Express em `src/`.
- **Persistência:** JSON local para desenvolvimento; Supabase no ambiente de produção configurado.
- **Testes:** testes automatizados em `tests/`, executados com `npm test`.

## Pastas principais

| Caminho | Responsabilidade |
|---|---|
| `client/src/components/` | Shell, navegação, assistente e painéis reutilizáveis |
| `client/src/views/` | Telas de pesquisas, resultados, riscos, medidas e organização |
| `client/src/core/` | Cliente da API, sessão e utilitários da interface |
| `client/src/styles/` | Tokens visuais e estilos dos componentes |
| `src/domain/` | Modelos de pesquisa, regras de ciclo, cálculos e relatórios |
| `src/routes/` | Endpoints da API e autorização por organização |
| `src/services/` | Ciclo de pesquisa, recomendações, ações, notificações e integrações |
| `src/config/` | Armazenamento, Supabase, criptografia e limites de requisição |
| `migrations/` | Migrações versionadas do banco |
| `tests/` | Testes unitários e de integração |
| `docs/` | Operação e documentação do projeto |

## Arquivos úteis

- `client/src/main.tsx`: inicializa a aplicação e conecta rotas e telas.
- `client/src/components/Shell.tsx`: navegação e estrutura da plataforma.
- `client/src/components/AIPet.tsx`: assistente contextual e tutorial.
- `src/server.js`: configura Express, segurança e entrega da interface compilada.
- `src/routes/surveyRoutes.js`: criação e gestão dos ciclos de pesquisa.
- `src/routes/reportRoutes.js`: consulta e exportação de resultados.
- `src/routes/managementRoutes.js`: riscos, recomendações, medidas e evidências.
- `src/domain/reporting.js`: agregação, publicação e comparação de resultados.
- `src/services/surveyLifecycle.js`: abertura, encerramento e processamento de ciclos.
- `src/services/recommendationService.js`: recomendações geradas a partir dos resultados.
- `src/services/actionAutomationService.js`: revisão de medidas entre ciclos compatíveis.
- `src/config/equilibraStorage.js`: fronteira de persistência local e Supabase.

## Fluxo funcional

1. A organização configura equipe, grupos e contexto.
2. Um gestor abre pesquisa para um ciclo.
3. O sistema coleta respostas e publica resultados conforme regras de proteção.
4. Sinais encontrados alimentam recomendações que a equipe pode aceitar ou descartar.
5. Medidas registram responsável, prazo, acompanhamento e evidências.
6. Um ciclo posterior permite revisar resultados compatíveis e a evolução das medidas.

As recomendações e comparações apoiam a decisão profissional. Não substituem diagnóstico, laudo, avaliação técnica ou validação dos instrumentos.
