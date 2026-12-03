# Equilibra

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

O público principal é a equipe interna de RH/SST de uma empresa. O RH opera a plataforma no cotidiano: organiza pessoas e grupos, configura pesquisas, acompanha respostas, examina resultados e conduz o acompanhamento das medidas. Trabalhadores participam por formulários web. Acessos administrativos, de edição e de consulta existem na implementação atual.

Confirmado pelo usuário em 21/10/2026: a experiência deve priorizar a equipe interna, não uma consultoria operando várias empresas.

## Product Purpose

Organizar a escuta das condições de trabalho e transformar dados coletivos em investigação, decisões, medidas de prevenção e acompanhamento. O produto deve tornar o trabalho do RH compreensível e executável, mantendo contexto entre pesquisa, resultado, avaliação e ação.

## Posicionamento

Equilibra é um MVP para RH/SST acompanhar condições coletivas de trabalho em ciclos. Automatiza coleta, consolidação, comparação compatível e geração de sinais e recomendações. O usuário decide se adota ou descarta uma recomendação; medidas aprovadas seguem para execução e acompanhamento.

A IA é apoio contextual, não um modelo treinado ou validado como especialista. Ela pode adaptar explicações e sugestões aos dados agregados, ao instrumento e ao contexto da organização. Regras de negócio controlam publicação, compatibilidade de ciclos e processamento dos sinais.

## Operating Context

- Aplicação web administrativa, utilizada em desktop e também acessível no celular.
- Participação dos trabalhadores pelo navegador, por link de pesquisa. Coleta por WhatsApp ficou fora desta etapa.
- Pessoas podem pertencer a grupos; os ciclos têm público, período, instrumento e encerramento.
- Ao encerrar o ciclo por prazo ou conclusão das respostas previstas, a plataforma consolida o resultado e procura um ciclo anterior compatível.
- Resultados coletivos geram sinais e recomendações automaticamente. A pessoa gestora pode adotar, ajustar ou descartar cada recomendação.
- Medidas têm responsável, prazo, critério de acompanhamento, registro de execução e revisão entre ciclos.
- Histórico, documentos e metodologia precisam acompanhar o processo. A experiência deve explicar o próximo passo e preservar o contexto do ciclo.
- O produto opera localmente em desenvolvimento e usa o Supabase configurado no servidor para persistência em produção. Cada integração externa depende das credenciais correspondentes.

## Capabilities and Constraints

### Escopo atual do MVP

- Interface React, TypeScript, Vite; API Node.js e Express.
- Persistência local para desenvolvimento e adaptador Supabase para operação configurada no servidor.
- Cadastro e importação de pessoas, grupos, ciclos de pesquisa web, relatórios coletivos, recomendações, riscos, medidas, evidências e histórico.
- Encerramento automático quando o prazo vence ou todas as respostas previstas chegam. O processamento publica o relatório elegível, registra sinais, atualiza medidas comparáveis e cria notificações.
- Comparação visual entre ciclos somente quando instrumento, versão e público passam pelas regras de compatibilidade e privacidade. Para o HSE, comparação mostra variação descritiva das médias; não cria faixa de risco.
- A pessoa gestora aprova, ajusta ou descarta recomendações. O sistema prepara prioridade e próximo passo quando os dados sustentam essa leitura; sinais comparativos permanecem identificados como comparativos.
- IA contextual opcional por variável de ambiente. O texto gerado fica salvo por ciclo e fator; integrações ausentes usam regras de fallback.

### Compromissos que devem ser preservados

- Não chamar roteiros próprios de instrumentos validados. Não apresentar português publicado pelo HSE como prova de validação no Brasil.
- Não apresentar relatório, pesquisa ou IA como comprovação automática de conformidade, laudo ou diagnóstico individual.
- Preservar perguntas, versões, regras de cálculo e resultados históricos durante refatoração visual.
- Distinguir público convidado, respostas recebidas e proteção de publicação. Cinco respostas não demonstram representatividade estatística.
- Não criar depoimentos, comprovações de treinamento, certificações, benchmarks ou resultados comerciais sem evidência.
- Não publicar dados locais, credenciais ou backups no repositório.

### Decisões abertas

- Validação psicométrica dos questionários autorais antes de habilitar coleta com alegações de validade.
- Revisão profissional dos critérios, recomendações e responsabilidades antes de uso como parte formal de AEP/PGR.
- Verificação ponta a ponta do ciclo automático em homologação com Supabase, incluindo notificações, comparação, atualização/encerramento dos sinais e exclusão em cascata.
- Backup e restauração comprovados, além de limites operacionais do adaptador atual antes de escalar ou executar múltiplas instâncias.
- Métricas de sucesso e evidência de piloto com equipes reais.

## Brand Commitments

Equilibra é o nome do produto. A comunicação do produto é em português brasileiro. O usuário exige clareza, localização coerente das funcionalidades, ausência de redundâncias e funcionamento integrado. A orientação estética futura será definida em etapa própria; o init não fixa uma nova paleta, tipografia ou composição.

## Evidências e limites

- Implementação em `src/` e `client/src/`; regras de instrumentos e interpretação em `SURVEY_METHODOLOGY.md` e `QECT_VALIDATION_PROTOCOL.md`.
- Os roteiros autorais ainda não têm validação psicométrica demonstrada. A versão portuguesa do HSE não é apresentada como adaptação validada no Brasil.
- Não há evidência de treinamento especializado da IA ou certificação do produto. Testes de software não demonstram validade metodológica.
- A comparação entre ciclos é descritiva e só aparece quando as regras de instrumento, versão, público e sigilo permitem.

## Product Principles

1. Automatizar o ciclo; pedir intervenção apenas quando uma decisão de gestão for necessária.
2. Mostrar a evolução anterior assim que o resultado atual ficar pronto, quando houver comparação válida.
3. Distinguir dado agregado, variação descritiva, sinal preventivo e avaliação técnica.
4. Preservar privacidade coletiva, rastreabilidade e integridade dos instrumentos e do histórico.
5. Não apresentar recomendação, IA ou comparação como diagnóstico, laudo ou comprovação automática de conformidade.
