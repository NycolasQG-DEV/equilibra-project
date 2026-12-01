# Metodologia de Pesquisa, Modelos e Proteção de Sigilo — Equilibra

Revisão metodológica. O uso de questionário, isoladamente, não comprova conformidade com NR-1/PGR.

---

## 1. Catálogo e status de disponibilidade

O fluxo atual disponibiliza o indicador HSE. O QECT Equilibra v0.1 é um protótipo original não habilitado para coleta, enquanto aguarda avaliação ética aplicável e um fluxo seguro para pesquisa. Os demais roteiros próprios listados permanecem no catálogo técnico e não estão habilitados para novas coletas.

### 1.1 Nove Roteiros Exploratórios Próprios (não habilitados)
Roteiros estruturados em escala Likert de 1 a 5 (1 = Percepção muito desfavorável a 5 = Percepção muito favorável):
1. **Organização e Condições de Trabalho (12 afirmações):** Avaliação geral do ambiente, ferramentas, demandas e relações.
2. **Demandas, Ritmo e Carga (6 afirmações):** Ritmo de trabalho, pressão temporal e equilíbrio físico/mental.
3. **Autonomia e Clareza de Papéis (5 afirmações):** Margem de decisão, clareza das metas e responsabilidades.
4. **Liderança, Apoio e Reconhecimento (6 afirmações):** Suporte da gestão imediata, escuta ativa e reconhecimento do esforço.
5. **Respeito, Assédio e Segurança Psicológica (6 afirmações):** Relações interpessoais, respeito à dignidade e liberdade para apontar falhas sem retaliação.
6. **Jornada, Pausas e Recuperação (5 afirmações):** Cumprimento da jornada, previsibilidade de pausas e desconexão fora do expediente.
7. **Mudanças e Comunicação (5 afirmações):** Transparência na transição de processos, tecnologia e comunicação interna.
8. **Pulso das Condições de Trabalho (4 afirmações):** Versão concisa de sondagem periódica rápida.
9. **Acompanhamento das Medidas (5 afirmações):** Monitoramento específico da percepção dos colaboradores sobre a eficácia de planos de ação já implantados.

*Nota:* Os modelos exploratórios próprios são roteiros técnicos de escuta interna voltados à prevenção, sem alegação de padronização psicométrica nacional.

---

### 1.2 Instrumento HSE (Health and Safety Executive — 35 Itens)
Versão integral de 35 itens traduzida e publicada pelo órgão britânico de saúde ocupacional. Utiliza duas escalas de resposta de 5 pontos:
- **Itens 1 a 23:** Escala de frequência (1 = Nunca a 5 = Sempre).
- **Itens 24 a 35:** Escala de concordância (1 = Discordo totalmente a 5 = Concordo totalmente).

#### Inversão Matemática de Itens Negativos
Para garantir que a regra interpretativa seja uniforme (**maior nota = melhor condição de trabalho**), o servidor inverte matematicamente os 12 itens formulados negativamente:

$$\text{Valor Calculado} = 6 - \text{Resposta Original}$$

Itens invertidos: **3, 5, 6, 9, 12, 14, 16, 18, 20, 21, 22 e 34**.

#### Dimensões e Subescalas HSE
A média de cada subescala é calculada individualmente por participante e, posteriormente, consolidada na média coletiva:
- **Demandas:** Itens 3, 6, 9, 12, 16, 18, 20, 22.
- **Controle:** Itens 2, 10, 15, 19, 25, 30.
- **Apoio da Gestão:** Itens 8, 23, 29, 33, 35.
- **Apoio dos Colegas:** Itens 7, 24, 27, 31.
- **Relações:** Itens 5, 14, 21, 34.
- **Papel:** Itens 1, 4, 11, 13, 17.
- **Mudanças:** Itens 26, 28, 32.

### 1.3 Questionário Equilibra de Condições de Trabalho (QECT — 32 itens)

Versão autoral **0.1.0-desenvolvimento**, com oito dimensões iniciais e quatro itens por dimensão. O protótipo permanece bloqueado para coleta.

- Escala única de frequência: Nunca, Raramente, Às vezes, Frequentemente, Sempre.
- Relatório apresenta apenas médias descritivas por dimensão. Não calcula score global, faixas, semáforos, tendências, diagnósticos ou recomendações automáticas.
- O instrumento ainda não foi submetido à validação psicométrica. O piloto não sustenta alegação de validade ou conformidade regulatória.
- Etapas propostas: revisão de conteúdo, entrevistas cognitivas, piloto operacional, avaliação ética aplicável, estudo psicométrico e confirmação em amostra independente. Detalhes em `QECT_VALIDATION_PROTOCOL.md`.

---

## 2. Faixas de Referência e Avaliação de Tendência

Para orientar a triagem visual e a priorização operacional de intervenções, o Equilibra classifica os fatores consolidados em 3 faixas semafóricas de sinalização:

| Faixa | Intervalo de Média | Semáforo | Interpretação Operacional (Triagem) |
|---|---|:---:|---|
| **Atenção Prioritária** | Média $< 2,80$ | 🔴 Vermelho | Ponto crítico com forte percepção desfavorável. Demanda investigação da atividade real e priorização de medidas no PGR. |
| **Cuidado / Monitoramento** | $2,80 \le \text{Média} < 3,60$ | 🟡 Amarelo | Condição intermediária. Requer acompanhamento periódico e fortalecimento dos controles existentes. |
| **Adequado / Protetivo** | Média $\ge 3,60$ | 🟢 Verde | Percepção predominantemente favorável. Manter as boas práticas organizacionais e reforçar a cultura de segurança. |

> [!IMPORTANT]
> **Nota de Enquadramento Regulatório:** As faixas de corte acima (2,80 e 3,60) são parâmetros internos de triagem operacional em revisão contínua. Elas **não** constituem faixas normativas da NR-1 nem determinam, por si sós, nível legal de risco ocupacional ou diagnóstico clínico de saúde.

### Avaliação de Tendência Histórica (Deltas Descritivos)
Ao comparar o ciclo atual com um ciclo anterior estritamente compatível (mesmo instrumento, público e escopo):
- **Variação Descritiva Favorável:** $\Delta > +0,15$ (indicativo de melhora relativa na percepção das condições de trabalho).
- **Variação Descritiva Desfavorável:** $\Delta < -0,15$ (indicativo de alerta / retração perceptível que requer apuração).
- **Estabilidade Relativa:** $-0,15 \le \Delta \le +0,15$ (flutuações dentro da margem operacional de tolerância).

*Nota Estatística:* Os deltas de ciclos refletem variações descritivas observadas na amostra. Eles **não** constituem comprovação inferencial de significância estatística nem nexo causal, os quais dependem de testes de hipótese e controle de variáveis intervenientes.

---

## 3. Diretrizes de Proteção de Sigilo, Quórum e Confidencialidade

### 3.1 Quórum Mínimo de Divulgação ($N \ge 5$)
Nenhum resultado quantitativo é divulgado para grupos com menos de 5 respondentes. A exigência de 5 respostas é estritamente uma **salvaguarda de supressão e proteção da confidencialidade** do respondente, impedindo a identificação direta de opiniões individuais.

> [!WARNING]
> **Distinção Essencial:** O cumprimento da barreira de $N \ge 5$ **não** garante, por si só, representatividade estatística ou suficiência amostral da empresa. A representatividade amostral deve ser avaliada pelo RH/SST considerando o tamanho da população total exposta, a distribuição das funções e as taxas de adesão.

### 3.2 Partição Determinística de Segmentos
Em pesquisas corporativas com múltiplos departamentos ou áreas:
1. O sistema mapeia o número de respondentes em cada segmento.
2. Segmentos com $n < 5$ são ordenados de forma crescente e fundidos em um grupo rotulado como *"Demais áreas (agrupadas)"*.
3. O processo de mescla continua até que o grupo agrupado alcance $n \ge 5$.
4. Se todos os segmentos precisarem ser agrupados, o sistema suprime a tabela de recortes e exibe unicamente a média corporativa total.

### 3.3 Supressão por Sobreposição Residual de Públicos
Se dois ciclos fechados em períodos próximos possuírem públicos com diferença estrita menor que 5 participantes (ex.: ciclo anterior com 181 pessoas e ciclo atual com 178 pessoas), a divulgação do ciclo mais recente é bloqueada com aviso preventivo. Essa regra neutraliza tentativas de inferência residual por cálculo diferencial ($Total_A - Total_B$).

---

## 4. Integração com a NR-1 (GRO/PGR) e a NR-17

Conforme o capítulo 1.5 da NR-1 (em vigor desde 26/05/2026) e as diretrizes do Guia de Fatores de Riscos Psicossociais do Ministério do Trabalho e Emprego (MTE):

1. **Questionário Não é Diagnóstico Conclusivo:** Questionários são ferramentas de triagem e escuta inicial. Eles não esgotam o processo de identificação de perigos e não dispensam a avaliação técnica dos processos, ambientes e da atividade real de trabalho.
2. **Integração com AEP e AET (NR-17):** A avaliação de riscos psicossociais deve subsidiar a Avaliação Ergonômica Preliminar (AEP) e, quando houver indicação de complexidade ou necessidade de aprofundamento, a Análise Ergonômica do Trabalho (AET).
3. **Quatro Camadas da Gestão:** A plataforma segrega de forma rastreável:
   - **Dado Observado:** Registros de pesquisas, observações e dados operacionais agregados.
   - **Interpretação:** Leitura descritiva de tendências com parâmetros transparentes.
   - **Hipótese:** Possíveis fatores contribuintes a investigar in loco (sem presunção de causa).
   - **Decisão Técnica/Organizacional:** Validação formal da avaliação e aprovação de medidas por profissional e organização competentes.
4. **Termo de Responsabilidade Técnica:** O relatório exige o registro formal de aceite pelo responsável técnico (médico do trabalho, engenheiro de segurança, ergonomista ou gestor de SST designado), reafirmando que o julgamento de risco e as medidas preventivas são de responsabilidade da organização.
