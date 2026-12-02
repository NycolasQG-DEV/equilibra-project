<div align="center">
  <img src="client/public/equilibra-mark.svg" alt="Símbolo Equilibra" width="92">
  <h1>Equilibra</h1>
  <p><strong>Escuta que vira ação.</strong><br>
  Uma plataforma para organizar ciclos de pesquisa, compreender sinais psicossociais e acompanhar medidas preventivas.</p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-20.12%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 20.12 ou superior">
    <img src="https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB" alt="React 19">
    <img src="https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white" alt="Express 5">
    <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8">
  </p>
</div>

---

## Projeto de TCC · 2026

Desenvolvido pelo **Squad Hortobots**, da turma **2DS2** do curso de **Desenvolvimento de Sistemas do SENAI Zerbini**.

**Integrantes:** Nycolas Gimenez · Tiago Gregório · Nicolas Medeiros · Vinicius Silva

## Sobre o Equilibra

Equilibra apoia equipes de RH e Segurança e Saúde no Trabalho na gestão contínua de fatores psicossociais. A plataforma conecta pesquisa, resultado, recomendação e acompanhamento em um só fluxo.

Em vez de deixar o usuário diante de dados soltos, o sistema ajuda a entender o que merece atenção, sugere próximos passos e mantém o histórico entre ciclos.

## Como funciona

```mermaid
flowchart LR
    A[Contexto da organização] --> B[Pesquisa do ciclo]
    B --> C[Resultados coletivos]
    C --> D[Sinais e recomendações]
    D --> E[Medidas preventivas]
    E --> F[Evidências e acompanhamento]
    F --> G[Novo ciclo comparável]
    G --> D
```

- **Pesquisas por ciclo:** configure público, período e questionário; compartilhe convites pela web.
- **Resultados coletivos:** consulte fatores, participação, tendências e relatórios de cada ciclo.
- **Recomendações:** receba sugestões relacionadas aos sinais encontrados e aceite ou descarte cada uma.
- **Medidas preventivas:** organize ações com responsável, prazo, critério de acompanhamento e evidências.
- **Revisão entre ciclos:** compare resultados compatíveis e acompanhe a evolução das medidas. Algumas decisões exigem revisão técnica.
- **Assistente contextual:** use o contexto da organização para orientar respostas e sugestões, quando o provedor de IA estiver configurado.
- **Equipe e acesso:** convide gestores e defina permissões para as informações necessárias a cada função.

## Princípios de uso

- Relatórios apresentam resultados coletivos; dados de grupos abaixo do mínimo configurado não são publicados.
- O sistema usa **cinco respostas como limite mínimo de publicação** em resultados protegidos. Esse limite reduz exposição de grupos pequenos, mas não prova representatividade estatística.
- Recomendações apoiam a decisão da equipe responsável. A plataforma não substitui análise profissional.
- Questionários próprios ainda são exploratórios e não têm validação psicométrica demonstrada neste projeto.
- O produto não emite diagnóstico clínico ou laudo, nem comprova sozinho conformidade legal ou regulatória.

## Tecnologias

| Camada | Tecnologias |
|---|---|
| Interface | React, TypeScript, Vite e CSS |
| API | Node.js e Express |
| Dados | Supabase em produção e persistência local para desenvolvimento |
| Relatórios | Exportações e documentos gerados pelo backend |
| IA e e-mail | Integrações opcionais, habilitadas por variáveis de ambiente |

## Executar localmente

**Requisito:** Node.js 20.12 ou superior.

```bash
git clone https://github.com/NycolasQG-DEV/equilibra-project.git
cd equilibra-project
npm install
npm run build
npm run dev
```

A aplicação fica em `http://localhost:3000`. O ambiente local pode usar persistência JSON sem credenciais de produção.

Para desenvolvimento com atualização rápida da interface, mantenha `npm run dev` em um terminal e execute `npm run client:dev` em outro. Acesse `http://localhost:5173`.

### Integrações

Configure somente as integrações que quiser usar. O arquivo [`.env.example`](.env.example) lista os parâmetros de e-mail. A configuração do Render e as variáveis de produção estão em [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

Não publique segredos no repositório. O modo de produção exige as credenciais e chaves de dados descritas no manual operacional.

## Verificações

```bash
npm run check
npm test
npm run build
```

`npm run e2e` executa a jornada ponta a ponta; `npm run qa` inicia um ambiente de demonstração com dados fictícios.

## Estrutura do projeto

```text
client/src/       interface React e componentes
src/domain/       regras de negócio e cálculos
src/routes/       API e controle de acesso
src/services/     ciclos, recomendações, ações, IA e e-mail
src/config/       armazenamento, segurança e integrações
migrations/       alterações versionadas do banco
tests/            testes unitários e de integração
docs/             documentação técnica e operacional
```

## Documentação

- [Mapa do código](docs/MAPA_DO_CODIGO.md)
- [Operação e configuração](docs/OPERATIONS.md)
- [Métodos e instrumentos](SURVEY_METHODOLOGY.md)
- [Visão do produto e limites](PRODUCT.md)

---

<p align="center">
  <sub>Equilibra · Trabalho de Conclusão de Curso · SENAI Zerbini · 2026</sub>
</p>
