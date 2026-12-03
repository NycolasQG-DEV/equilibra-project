const crypto = require('node:crypto');
const { read, writeMany } = require('../config/equilibraStorage');
const { surveyInstrument } = require('../domain/instruments');
const { buildCycleReport } = require('../domain/reporting');
const { MIN_RESULTS } = require('./surveyLifecycle');

function ensureReports(accountId) {
  const reports = read('reports');
  const surveys = read('surveys');
  let reportsChanged = false;
  let surveysChanged = false;
  const accountSurveys = surveys.filter((survey) => survey.accountId === accountId);
  const responses = read('responses');

  for (const survey of accountSurveys) {
    if (survey.audienceScopeFingerprint) continue;
    const groupIds = survey.groupIds || (survey.groupId ? [survey.groupId] : []);
    if (!groupIds.length) continue;
    survey.audienceScopeFingerprint = crypto.createHash('sha256')
      .update([...new Set(groupIds)].sort().join(':'))
      .digest('hex');
    surveysChanged = true;
  }

  const closedSurveys = accountSurveys
    .filter((survey) => survey.status === 'closed')
    .sort((a, b) => new Date(a.closedAt || a.endsAt).getTime() - new Date(b.closedAt || b.endsAt).getTime());

  for (const survey of closedSurveys) {
    const existing = reports.find((report) => report.surveyId === survey.id);
    if (existing) {
      if (!existing.audienceScopeFingerprint && survey.audienceScopeFingerprint) {
        existing.audienceScopeFingerprint = survey.audienceScopeFingerprint;
        reportsChanged = true;
      }
      const storedResult = existing.published ? existing.result : null;
      if (JSON.stringify(survey.result ?? null) !== JSON.stringify(storedResult ?? null)) {
        survey.result = storedResult;
        surveysChanged = true;
      }
      continue;
    }
    const previousReports = reports.filter((report) => report.accountId === accountId && report.surveyId !== survey.id);
    const previousSurveys = accountSurveys.filter((row) => row.id !== survey.id);
    const report = buildCycleReport({
      survey,
      instrument: surveyInstrument(survey),
      responses: responses.filter((response) => response.accountId === accountId && response.surveyId === survey.id),
      previousReports,
      previousSurveys,
      minResults: MIN_RESULTS,
    });
    reports.push(report);
    survey.result = report.published ? report.result : null;
    surveysChanged = true;
    reportsChanged = true;
  }

  if (reportsChanged || surveysChanged) {
    writeMany({
      ...(reportsChanged ? { reports } : {}),
      ...(surveysChanged ? { surveys } : {}),
    });
  }
  const published = reports
    .filter((report) => report.accountId === accountId)
    .sort((a, b) => b.closedAt.localeCompare(a.closedAt));
  const followup = require('./actionAutomationService');
  followup.recordMeasurementAttempts(accountId, published);
  followup.processPublishedReports(accountId, published);
  require('./riskSignalService').ensureSignals(accountId, published);
  require('./cycleRiskReviewService').reviewPublishedReports(accountId, published);
  return published;
}

module.exports = { ensureReports };
