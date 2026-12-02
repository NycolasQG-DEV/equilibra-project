const repo = require('../repositories/managementRepository');
const { compareReports } = require('../domain/analysis');
const { today } = require('../domain/dates');

const FAVORABLE_DELTA = 0.3;
const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  daysBeforeDue: 1,
  overdueIntervalDays: 7,
};

function isReportAfterImplementation(action, currentReport, baselineReport, allowSameDayReport = false) {
  if (!currentReport || !baselineReport) return false;
  if (new Date(currentReport.closedAt) <= new Date(baselineReport.closedAt)) return false;
  const completedAt = action.implementationRecord?.completedAt;
  if (!completedAt) return false;
  if (allowSameDayReport) {
    return currentReport.closedAt.slice(0, 10) >= completedAt;
  }
  const recordedAt = action.implementationRecord?.recordedAt;
  if (recordedAt && currentReport.closedAt.slice(0, 10) === completedAt) {
    return currentReport.closedAt > recordedAt;
  }
  return currentReport.closedAt > `${completedAt}T23:59:59.999Z`;
}

function evaluateAction(action, assessment, currentReport, baselineReport, options = {}) {
  if (action.status !== 'implemented' || !action.implementationRecord?.completedAt) return null;
  if (!isReportAfterImplementation(action, currentReport, baselineReport, Boolean(options.allowSameDayReport))) {
    return null;
  }
  const comparison = compareReports(currentReport, baselineReport);
  if (!comparison.comparable) {
    return {
      comparable: false,
      outcome: 'inconclusive',
      reason: comparison.reason,
    };
  }
  const factor = comparison.factors.find((row) => row.key === assessment.factor);
  if (!factor || factor.suppressed || !Number.isFinite(factor.delta)) {
    return {
      comparable: false,
      outcome: 'inconclusive',
      reason: factor?.suppressed
        ? 'Fator suprimido neste ciclo pelas regras de privacidade e quórum mínimo.'
        : 'Fator ausente ou sem amostra comparável no ciclo de acompanhamento.',
    };
  }
  const threshold = Number(action.successThreshold) || FAVORABLE_DELTA;
  const outcome = factor.delta >= threshold
    ? 'improved'
    : factor.delta <= -threshold
      ? 'worsened'
      : factor.delta > 0
        ? 'small_improvement'
        : factor.delta < 0
          ? 'small_decline'
          : 'neutral';

  const observationOnly = Boolean(options.observationOnly);
  const technicalReviewOnly = action.evaluationMode === 'technical_review';
  const shouldAutoComplete = outcome === 'improved' && !observationOnly && !technicalReviewOnly;
  const needsTechnicalReview = outcome === 'improved' && (observationOnly || technicalReviewOnly);
  const replanSuggested = ['small_improvement', 'small_decline', 'neutral'].includes(outcome);

  const status = shouldAutoComplete
    ? 'effective'
    : outcome === 'worsened' && !observationOnly
      ? 'ineffective'
      : 'implemented';

  return {
    comparable: true,
    outcome,
    efficacyStatus: outcome,
    status,
    shouldAutoComplete,
    needsTechnicalReview,
    replanSuggested,
    alertNeeded: outcome === 'worsened',
    observationOnly,
    ruleApplied: shouldAutoComplete
      ? `Variação observada (${factor.delta}) >= limiar (${threshold}) no mesmo instrumento e público comparável`
      : outcome === 'improved'
        ? 'Melhora observada encaminhada para revisão técnica'
        : outcome === 'worsened'
          ? `Piora observada (${factor.delta} <= -${threshold}); alerta enviado à equipe`
          : 'Sem mudança suficiente para conclusão automática',
    baselineScore: factor.previous,
    measurementScore: factor.average,
    delta: factor.delta,
    threshold,
    instrumentId: currentReport.instrument?.id || null,
    instrumentVersion: currentReport.instrument?.version ?? null,
    baselineResponseCount: baselineReport.responseCount ?? null,
    measurementResponseCount: currentReport.responseCount ?? null,
    reportId: currentReport.id,
    evaluatedAt: new Date().toISOString(),
  };
}

function recordMeasurementAttempts(accountId, reports) {
  const workspace = repo.get(accountId);
  const ordered = [...reports]
    .filter((report) => report.published)
    .sort((a, b) => a.closedAt.localeCompare(b.closedAt));

  for (const action of workspace.actions || []) {
    if (
      action.status !== 'implemented' ||
      !action.implementationRecord?.completedAt ||
      action.reviewOutcome?.source === 'automatic_cycle'
    ) {
      continue;
    }
    const assessment = (workspace.assessments || []).find((row) => row.id === action.assessmentId);
    const baseline = ordered.find((report) => report.id === assessment?.reportId);
    if (!assessment || !baseline) continue;

    const visited = new Set([
      ...(action.measurementAttemptReportIds || []),
      ...(action.measurementReportId ? [action.measurementReportId] : []),
    ]);

    for (const report of ordered) {
      if (
        report.id === baseline.id ||
        visited.has(report.id) ||
        !isReportAfterImplementation(action, report, baseline, false)
      ) {
        continue;
      }
      const comparison = compareReports(report, baseline);
      if (comparison.comparable) continue;
      repo.transaction({ id: accountId, name: 'Sistema de acompanhamento' }, 'action.cycle_not_comparable', (data) => {
        const row = repo.find(data.actions, action.id);
        row.measurementAttemptReportIds = [...(row.measurementAttemptReportIds || []), report.id];
        row.latestMeasurementNote = comparison.reason;
        row.updatedAt = new Date().toISOString();
        return row;
      });
      visited.add(report.id);
    }
  }
}

function processPublishedReports(accountId, reports, options = {}) {
  const workspace = repo.get(accountId);
  const observationOnly =
    options.observationOnly ?? Boolean(workspace.automationSettings?.observationOnly);
  const ordered = [...reports]
    .filter((report) => report.published)
    .sort((a, b) => a.closedAt.localeCompare(b.closedAt));

  for (const original of workspace.actions || []) {
    if (original.status !== 'implemented' || !original.implementationRecord?.completedAt) continue;
    const assessment = (workspace.assessments || []).find((row) => row.id === original.assessmentId);
    const baseline = ordered.find((report) => report.id === assessment?.reportId);
    if (!assessment || !baseline) continue;

    const visited = new Set([
      ...(original.measurementReportIds || []),
      ...(original.measurementAttemptReportIds || []),
    ]);

    for (const report of ordered) {
      if (
        visited.has(report.id) ||
        report.id === baseline.id ||
        !isReportAfterImplementation(original, report, baseline, false)
      ) {
        continue;
      }
      const result = evaluateAction(original, assessment, report, baseline, { observationOnly });
      if (!result) continue;
      visited.add(report.id);
      if (!result.comparable) continue;

      repo.transaction({ id: accountId, name: 'Sistema de acompanhamento' }, 'action.cycle_measured', (data) => {
        const action = repo.find(data.actions, original.id);
        if (action.status !== 'implemented' || (action.measurementReportIds || []).includes(report.id)) {
          return action;
        }
        action.measurementReportIds = [...(action.measurementReportIds || []), report.id];
        const outcomeRecord = { ...result, source: 'automatic_cycle', causalClaim: false };
        const history = [...(action.measurementHistory || []), outcomeRecord];

        const note = result.needsTechnicalReview
          ? 'Melhora observada no ciclo; encaminhada para revisão técnica conforme configuração da medida.'
          : result.replanSuggested
            ? 'Sem mudança suficiente entre os ciclos; avalie replanejar a medida.'
            : null;

        repo.update(
          action,
          {
            status: result.status,
            measurementReportId: report.id,
            measurementDelta: result.delta,
            reviewOutcome: outcomeRecord,
            measurementHistory: history,
            latestMeasurementNote: note || action.latestMeasurementNote || null,
            review: result.shouldAutoComplete || result.status === 'ineffective'
              ? `Avaliação automática: variação de ${result.delta} ponto(s), comparada com o limiar de ${result.threshold}.`
              : action.review,
          },
          action.version,
        );

        if (result.shouldAutoComplete && action.ownerUserId) {
          require('./notificationService').queueInWorkspace(data, {
            key: `action-thanks:${action.id}:${report.id}`,
            type: 'action_thanks',
            userId: action.ownerUserId,
            actionId: action.id,
            reportId: report.id,
          });
        }
        if (result.outcome === 'worsened') {
          require('./notificationService').queueTeamAlertInWorkspace(data, accountId, {
            key: `action-worsened:${action.id}:${report.id}`,
            actionId: action.id,
            reportId: report.id,
          });
        }
        return action;
      });
      break;
    }
  }
}

function getReminderSettings(workspace) {
  const raw = workspace?.reminderSettings || {};
  return {
    enabled: raw.enabled !== false,
    daysBeforeDue: Number.isInteger(Number(raw.daysBeforeDue))
      ? Math.min(14, Math.max(0, Number(raw.daysBeforeDue)))
      : DEFAULT_REMINDER_SETTINGS.daysBeforeDue,
    overdueIntervalDays: Number.isInteger(Number(raw.overdueIntervalDays))
      ? Math.min(30, Math.max(1, Number(raw.overdueIntervalDays)))
      : DEFAULT_REMINDER_SETTINGS.overdueIntervalDays,
  };
}

function enqueueDueReminders(accountId, currentDay = today()) {
  const workspace = repo.get(accountId);
  const settings = getReminderSettings(workspace);
  if (!settings.enabled) return;

  const current = new Date(`${currentDay}T00:00:00Z`);
  for (const action of workspace.actions || []) {
    if (!action.ownerUserId || !['planned', 'in_progress'].includes(action.status)) continue;
    const due = new Date(`${action.dueDate}T00:00:00Z`);
    const days = Math.round((due - current) / 86400000);
    const shouldRemind =
      days === 0 ||
      (settings.daysBeforeDue > 0 && days === settings.daysBeforeDue) ||
      (days < 0 && Math.abs(days) % settings.overdueIntervalDays === 0);
    if (!shouldRemind) continue;

    repo.transaction({ id: accountId, name: 'Sistema de lembretes' }, 'notification.reminder_queued', (data) => {
      require('./notificationService').queueInWorkspace(data, {
        key: `action-reminder:${action.id}:${currentDay}`,
        type: 'action_reminder',
        userId: action.ownerUserId,
        actionId: action.id,
      });
      return { id: action.id };
    });
  }
}

module.exports = {
  FAVORABLE_DELTA,
  DEFAULT_REMINDER_SETTINGS,
  getReminderSettings,
  evaluateAction,
  processPublishedReports,
  recordMeasurementAttempts,
  enqueueDueReminders,
};
