const repo = require('../repositories/managementRepository');
const { compareReports } = require('../domain/analysis');
const { recommendationsForReport } = require('./recommendationService');

const DIRECTION_BY_INSTRUMENT = {
  'hse-indicator-pt': 'higher_is_better',
  'equilibra-qect': 'lower_is_better',
  'percepcao-exploratoria': 'higher_is_better',
};
const MIN_IMPROVEMENT = 0.3;

function favorableDelta(instrumentId, delta) {
  const direction = DIRECTION_BY_INSTRUMENT[instrumentId];
  if (!direction || !Number.isFinite(delta)) return null;
  return direction === 'higher_is_better' ? delta : -delta;
}

function reviewPublishedReports(accountId, reports) {
  const ordered = (reports || [])
    .filter((report) => report?.accountId === accountId && report.published)
    .sort((a, b) => String(a.closedAt).localeCompare(String(b.closedAt)));
  if (!ordered.length) return [];

  const workspace = repo.get(accountId);
  const candidates = (workspace.assessments || []).flatMap((assessment) => {
    if (!['investigating', 'evaluated'].includes(assessment.status)) return [];
    const origin = ordered.find((report) => report.id === assessment.reportId);
    if (!origin) return [];
    const alreadyReviewed = new Set(assessment.cycleReviewReportIds || []);
    const laterReports = ordered.filter((current) =>
      current.id !== origin.id && !alreadyReviewed.has(current.id)
        && String(current.closedAt) > String(origin.closedAt))
    const latest = laterReports.at(-1);
    return latest ? [{ assessmentId: assessment.id, originId: origin.id, currentId: latest.id }] : [];
  });
  const reportById = new Map(ordered.map((report) => [report.id, report]));
  const updated = [];

  for (const candidate of candidates) {
    const assessment = (repo.get(accountId).assessments || []).find((row) => row.id === candidate.assessmentId);
    const origin = reportById.get(candidate.originId);
    const current = reportById.get(candidate.currentId);
    if (!assessment || !origin || !current || !['investigating', 'evaluated'].includes(assessment.status)) continue;
    const comparison = compareReports(current, origin);
    if (!comparison.comparable) continue;
    const factor = comparison.factors.find((row) => row.key === assessment.factor);
    if (!factor || !Number.isFinite(factor.delta)) continue;

    const instrumentId = current.instrument?.id;
    const favorable = favorableDelta(instrumentId, factor.delta);
    if (favorable == null) continue;
    const currentSignal = recommendationsForReport(current).some((row) => row.factorKey === assessment.factor);
    const disappeared = !currentSignal && favorable >= MIN_IMPROVEMENT;
    const outcome = disappeared ? 'disappeared' : favorable > 0 ? 'improved' : favorable < 0 ? 'worsened' : 'unchanged';
    const key = `risk-cycle:${assessment.id}:${current.id}`;

    const result = repo.transaction(
      { id: accountId, userId: accountId, name: 'Revisão automática de ciclo' },
      'assessment.cycle_reviewed',
      (data) => {
        const row = repo.find(data.assessments, assessment.id);
        row.cycleReviewReportIds ||= [];
        if (row.cycleReviewReportIds.includes(current.id)) return row;
        const review = {
          reportId: current.id,
          previousReportId: origin.id,
          previousScore: factor.previous,
          score: factor.average,
          delta: factor.delta,
          favorableDelta: Math.round(favorable * 100) / 100,
          signalPresent: currentSignal,
          outcome,
          reviewedAt: new Date().toISOString(),
        };
        row.cycleReviewReportIds.push(current.id);
        row.latestReportId = current.id;
        row.cycleReview = review;
        row.cycleReviewHistory = [...(row.cycleReviewHistory || []), review];
        row.triageScore = factor.average;
        row.triageReason = outcome === 'disappeared'
          ? 'O sinal deixou de aparecer após melhora no ciclo comparável.'
          : outcome === 'improved'
            ? currentSignal
              ? 'O indicador melhorou no ciclo comparável, mas o sinal continua presente.'
              : 'O indicador melhorou, mas ainda não atingiu a variação mínima para encerrar automaticamente.'
            : outcome === 'worsened'
              ? 'O indicador piorou no ciclo comparável.'
              : 'O indicador permaneceu estável no ciclo comparável.';
        if (disappeared) row.status = 'resolved';
        row.version += 1;
        row.updatedAt = review.reviewedAt;

        data.inboxEvents ||= [];
        if (!data.inboxEvents.some((event) => event.key === key)) {
          data.inboxEvents.push({
            key,
            category: 'riscos',
            title: outcome === 'disappeared' ? 'Sinal não reapareceu' : 'Risco atualizado pelo novo ciclo',
            message: `${row.title}: ${outcome === 'disappeared' ? 'o sinal deixou de aparecer após melhora relevante.' : outcome === 'improved' ? currentSignal ? 'houve melhora, mas o sinal continua presente.' : 'houve melhora, ainda abaixo do limite para encerramento automático.' : outcome === 'worsened' ? 'o indicador piorou.' : 'o indicador permaneceu estável.'}`,
            targetId: row.id,
            reportId: current.id,
            createdAt: review.reviewedAt,
          });
        }
        return row;
      },
    );
    updated.push(result);
  }
  return updated;
}

module.exports = { MIN_IMPROVEMENT, favorableDelta, reviewPublishedReports };
