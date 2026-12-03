const storage = require('../config/equilibraStorage');

async function deleteSurveyCycles(accountId, requestedIds) {
  const ids = new Set(requestedIds);
  const surveys = storage.read('surveys').filter((row) => row.accountId === accountId && ids.has(row.id));
  const deletedSurveyIds = new Set(surveys.map((row) => row.id));
  if (!deletedSurveyIds.size) return 0;

  const reports = storage.read('reports');
  const deletedReportIds = new Set(reports
    .filter((row) => deletedSurveyIds.has(row.surveyId))
    .map((row) => row.id));
  const workspaceRows = storage.read('management');
  const workspace = workspaceRows.find((row) => row.id === accountId);
  const removedAssessments = new Set((workspace?.assessments || [])
    .filter((row) => deletedReportIds.has(row.reportId))
    .map((row) => row.id));
  const removedActions = new Set((workspace?.actions || [])
    .filter((row) => removedAssessments.has(row.assessmentId) || deletedReportIds.has(row.reportId))
    .map((row) => row.id));

  const changes = {
    surveys: storage.read('surveys').filter((row) => !deletedSurveyIds.has(row.id)),
    invitations: storage.read('invitations').filter((row) => !deletedSurveyIds.has(row.surveyId)),
    responses: storage.read('responses').filter((row) => !deletedSurveyIds.has(row.surveyId)),
    reports: reports.filter((row) => !deletedReportIds.has(row.id)),
    evidences: storage.read('evidences').filter((row) => row.accountId !== accountId
      || (!deletedSurveyIds.has(row.surveyId) && !removedAssessments.has(row.assessmentId))),
  };

  const allManagement = workspaceRows.map((row) => {
    if (row.id !== accountId) return row;
    const referencesDeletedCycle = (item) => deletedReportIds.has(item.reportId)
      || deletedSurveyIds.has(item.surveyId)
      || removedAssessments.has(item.assessmentId)
      || removedActions.has(item.actionId)
      || [...deletedSurveyIds, ...deletedReportIds, ...removedAssessments, ...removedActions]
        .some((id) => JSON.stringify(item).includes(id));
    return {
      ...row,
      assessments: (row.assessments || []).filter((item) => !removedAssessments.has(item.id)),
      actions: (row.actions || []).filter((item) => !removedActions.has(item.id)),
      recommendations: (row.recommendations || []).filter((item) => !referencesDeletedCycle(item)),
      aiRecommendations: (row.aiRecommendations || []).filter((item) => !referencesDeletedCycle(item)),
      riskSignals: (row.riskSignals || []).filter((item) => !referencesDeletedCycle(item)),
      inboxEvents: (row.inboxEvents || []).filter((item) => !referencesDeletedCycle(item)),
      inboxRead: (row.inboxRead || []).filter((item) => ![...deletedSurveyIds, ...deletedReportIds, ...removedAssessments].some((id) => item.key?.includes(id))),
      notifications: (row.notifications || []).filter((item) => !referencesDeletedCycle(item)),
      schedules: (row.schedules || []).filter((item) => !deletedSurveyIds.has(item.surveyId)),
      audit: (row.audit || []).filter((item) => !referencesDeletedCycle(item)
        && ![...deletedSurveyIds, ...deletedReportIds, ...removedAssessments, ...removedActions].includes(item.entityId)),
    };
  });
  changes.management = allManagement;
  await storage.writeMany(changes);
  return deletedSurveyIds.size;
}

module.exports = { deleteSurveyCycles };
