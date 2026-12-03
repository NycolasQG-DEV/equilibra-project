const repo = require('../repositories/managementRepository');
const { recommendationsForReport } = require('./recommendationService');

function urgencyFor(recommendation) {
  if (recommendation.kind !== 'operational_signal') return { rank: 1, label: 'Sinal comparativo' };
  if (recommendation.level === 'atencao') return { rank: 3, label: 'Atenção' };
  return { rank: 2, label: 'Cuidado' };
}

function ensureSignals(accountId, reports) {
  const pending = (reports || []).filter((report) => report.accountId === accountId && report.published);
  if (!pending.length) return [];
  const workspace = repo.get(accountId);
  const existing = new Set((workspace.riskSignals || []).map((row) => `${row.reportId}:${row.factorKey}`));
  const decided = new Set((workspace.recommendations || [])
    .filter((row) => ['adopt', 'adjust', 'dismiss'].includes(row.choice))
    .map((row) => `${row.reportId}:${row.factorKey}`));
  const additions = pending.flatMap((report) => recommendationsForReport(report)
    .filter((recommendation) => !existing.has(`${report.id}:${recommendation.factorKey}`)
      && !decided.has(`${report.id}:${recommendation.factorKey}`))
    .map((recommendation) => {
      const urgency = urgencyFor(recommendation);
      return repo.create({
        reportId: report.id,
        factorKey: recommendation.factorKey,
        factorLabel: recommendation.factorLabel,
        recommendation: structuredClone(recommendation),
        kind: recommendation.kind,
        urgencyRank: urgency.rank,
        urgencyLabel: urgency.label,
        status: 'pending',
      });
    }));
  if (!additions.length) return workspace.riskSignals || [];
  repo.transaction({ id: accountId, userId: accountId, name: 'Sistema' }, 'risk.signals_identified', (data) => {
    data.riskSignals ||= [];
    const keys = new Set(data.riskSignals.map((row) => `${row.reportId}:${row.factorKey}`));
    for (const signal of additions) {
      const key = `${signal.reportId}:${signal.factorKey}`;
      if (!keys.has(key)) {
        data.riskSignals.push(signal);
        keys.add(key);
      }
    }
    return { id: additions[0].reportId, count: additions.length };
  });
  return repo.get(accountId).riskSignals || [];
}

module.exports = { ensureSignals };
