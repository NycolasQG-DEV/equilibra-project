const { read, write } = require('../../config/equilibraStorage');
const { aggregate } = require('../../domain/analysis');
const { surveyInstrument } = require('../../domain/instruments');
const { closeExpiredSurveys, closeCompletedSurveys, openScheduledSurveys } = require('../../services/surveyLifecycle');
const { ensureReports } = require('../../services/reportLifecycleService');
const { MIN_RESULTS, scoped } = require('./authContext');

function publishableAggregate(survey, responses) {
  if (responses.length > (survey.memberIds?.length || 0)) return null;
  const audience = new Set(survey.memberIds || []);
  for (const other of scoped('surveys', survey.accountId)) {
    if (other.id === survey.id || other.status !== 'closed' || !other.result) continue;
    const previous = new Set(other.memberIds || []);
    const common = [...audience].filter((value) => previous.has(value)).length;
    const left = audience.size - common;
    const right = previous.size - common;
    if (common && ((left > 0 && left < MIN_RESULTS) || (right > 0 && right < MIN_RESULTS))) {
      return null;
    }
  }
  return aggregate(responses, surveyInstrument(survey));
}

function surveySummary(survey, accountId) {
  const accountGroups = scoped('groups', accountId);
  const surveyGroupIds = survey.groupIds || (survey.groupId ? [survey.groupId] : []);
  const surveyGroups = surveyGroupIds
    .map((gid) => accountGroups.find((g) => g.id === gid))
    .filter(Boolean);
  const groupName =
    survey.status === 'closed' && survey.groupNamesSnapshot
      ? survey.groupNamesSnapshot.join(', ')
      : surveyGroups.length > 1
        ? surveyGroups.map((g) => g.name).join(', ')
        : surveyGroups[0]?.name || 'Grupo removido';
  const responses = scoped('responses', accountId).filter((item) => item.surveyId === survey.id);
  const usedInvitations =
    survey.status !== 'closed'
      ? scoped('invitations', accountId).filter(
          (i) => i.surveyId === survey.id && i.used === true
        ).length
      : 0;
  const responseCount =
    survey.status === 'closed'
      ? survey.responseCount ?? responses.length
      : Math.max(responses.length, usedInvitations);
  const totalMembers = survey.memberIds?.length || 0;
  const target = survey.participationTarget || 0.7;
  const pct70 = totalMembers > 0 ? Math.ceil(totalMembers * target) : 0;
  const participationRate = totalMembers > 0 ? responseCount / totalMembers : 0;
  const isExpired =
    Number.isFinite(new Date(survey.endsAt).getTime()) &&
    new Date(survey.endsAt).getTime() <= Date.now();
  const meetsTarget = responseCount >= pct70 && pct70 > 0;
  const publicationEligible = meetsTarget && Boolean(publishableAggregate(survey, responses));
  const canCloseEarly = survey.status === 'open' && !isExpired && publicationEligible;
  const closeEarlyReason = canCloseEarly
    ? null
    : !meetsTarget
      ? `Disponível ao atingir 70% de participação (${pct70} respostas).`
      : !publicationEligible
        ? 'A amostra ainda não atende aos critérios de publicação e sigilo.'
        : null;
  const savedReport = scoped('reports', accountId).find((row) => row.surveyId === survey.id);
  const result =
    survey.status === 'closed'
      ? savedReport
        ? savedReport.result
        : survey.result || publishableAggregate(survey, responses)
      : null;
  return {
    ...survey,
    groupIds: surveyGroupIds,
    groups: surveyGroups.map((g) => ({
      id: g.id,
      name: g.name,
      color: g.color,
      memberCount: (g.memberIds || []).length,
    })),
    groupNames: surveyGroups.map((g) => g.name),
    groupName,
    groupSize: totalMembers,
    invitedCount: totalMembers,
    responsesCount: responseCount,
    responseCount,
    participationRate,
    participationTarget: target,
    canClose: canCloseEarly || isExpired,
    canCloseEarly,
    closeEarlyReason,
    pct70,
    isExpired,
    result,
    liveResult: null,
  };
}

function closeExpired(accountId, req = null) {
  const expired = closeExpiredSurveys(accountId);
  const completed = closeCompletedSurveys(accountId);
  // Repair missing reports too, including cycles already closed by scheduler.
  ensureReports(accountId);
  const baseUrl = req ? `${req.protocol}://${req.get('host')}` : '';
  openScheduledSurveys(accountId, baseUrl);
  return {
    changed: expired.changed || completed.changed,
    closedIds: [...expired.closedIds, ...completed.closedIds],
  };
}

module.exports = {
  publishableAggregate,
  surveySummary,
  ensureReports,
  closeExpired,
};
