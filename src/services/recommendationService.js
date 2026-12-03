const DESCRIPTIVE_DIRECTIONS = {
  "hse-indicator-pt": "lower_is_worse",
  "equilibra-qect": "higher_is_worse",
};

const FACTOR_MEASURES = {
  demandas: "Revise volume de tarefas, prazos e distribuição de demandas com a equipe.",
  volume_quantitativo: "Revise volume de tarefas, prazos e distribuição de demandas com a equipe.",
  ritmo: "Analise picos de urgência e ajuste ritmo e pausas com a equipe.",
  autonomia: "Revise como a equipe participa das decisões sobre ordem e forma de executar o trabalho.",
  controle: "Revise a margem de decisão da equipe sobre a organização do trabalho.",
  apoio_lideranca: "Defina como a equipe pode pedir apoio e receber retorno da liderança.",
  apoio_gestao: "Defina como a equipe pode pedir apoio e receber retorno da liderança.",
  colegas: "Mapeie dependências entre colegas e combine formas práticas de cooperação.",
  apoio_colegas: "Mapeie dependências entre colegas e combine formas práticas de cooperação.",
  relacoes: "Revise como conflitos e relatos de desrespeito são acolhidos e tratados.",
  papel: "Alinhe responsabilidades, prioridades e quem decide em caso de conflito.",
  mudancas: "Comunique mudanças com antecedência e abra espaço para dúvidas da equipe.",
  recuperacao: "Revise pausas, jornadas e condições para recuperação entre períodos de trabalho.",
  descanso: "Revise pausas, jornadas e condições para recuperação entre períodos de trabalho.",
};

function factorRows(report) {
  return (Array.isArray(report?.factors) ? report.factors : Array.isArray(report?.result) ? report.result : [])
    .filter((factor) => Number.isFinite(Number(factor.average ?? factor.mean)))
    .map((factor) => ({ ...factor, average: Number(factor.average ?? factor.mean) }));
}

function descriptiveRecommendations(report, factors) {
  const instrumentId = report.instrument?.id || report.methodologyDetails?.instrumentId;
  const direction = DESCRIPTIVE_DIRECTIONS[instrumentId];
  if (!direction || factors.length < 2) return [];

  const mean = factors.reduce((sum, factor) => sum + factor.average, 0) / factors.length;
  const candidates = factors
    .map((factor) => ({ factor, gap: factor.average - mean }))
    .filter(({ gap }) => direction === "lower_is_worse" ? gap < 0 : gap > 0)
    .sort((a, b) => direction === "lower_is_worse" ? a.gap - b.gap : b.gap - a.gap)
    .slice(0, 3);

  return candidates.map(({ factor }) => ({
    factorKey: factor.key,
    factorLabel: factor.label || factor.key,
    score: factor.average,
    kind: "comparative_signal",
    basis: "Comparação descritiva entre fatores do mesmo ciclo; sem ponto de corte validado.",
    reason: `A média ${factor.average.toFixed(2)} ficou ${direction === "lower_is_worse" ? "abaixo" : "acima"} da média geral deste ciclo (${mean.toFixed(2)}). É um sinal comparativo para conversa com a equipe, não uma classificação de risco.`,
    suggestedAction: FACTOR_MEASURES[factor.key] || `Converse com a equipe sobre ${factor.label || factor.key} e defina uma melhoria para testar.`,
  }));
}

function recommendationsForReport(report) {
  if (!report?.published) return [];
  const factors = factorRows(report);
  const descriptiveOnly = report.instrument?.interpretationMode === "descriptive-only"
    || report.methodologyDetails?.interpretationMode === "descriptive-only";

  if (descriptiveOnly) return descriptiveRecommendations(report, factors);

  const factorByKey = new Map(factors.map((factor) => [factor.key, factor]));
  const rows = Array.isArray(report.recommendations) ? report.recommendations : [];
  return rows.flatMap((item) => {
    const factorKey = item.factorKey || item.fatorKey;
    const factor = factorByKey.get(factorKey);
    if (!factorKey || !factor || !["atencao", "cuidado"].includes(factor.level)) return [];
    const score = Number(item.score ?? item.media ?? factor.average);
    return [{
      factorKey,
      factorLabel: item.factorLabel || item.fatorLabel || factor.label || factorKey,
      score,
      level: factor.level,
      kind: "operational_signal",
      basis: "Faixa operacional interna, não ponto de corte validado. Confirme no contexto do trabalho.",
      reason: `${factor.level === "atencao" ? "Faixa de atenção" : "Faixa de cuidado"} indicada pela regra deste modelo (média ${score.toFixed(2)}). É um alerta de triagem, não uma decisão final de risco.`,
      suggestedAction: item.action || item.acao || `Revise ${factor.label || factorKey} com a equipe e defina uma medida compatível com a atividade.`,
    }];
  });
}

module.exports = { recommendationsForReport };
