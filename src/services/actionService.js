const storage = require('../config/equilibraStorage');
const repo = require('../repositories/managementRepository');
const {
  DomainError,
  validateAction,
  required,
  text,
  dateOnly,
} = require('../domain/workflow');
const { compareReports } = require('../domain/analysis');
const { today } = require('../domain/dates');
const notificationService = require('./notificationService');
const actionAutomationService = require('./actionAutomationService');

const ASSIGNABLE_ROLES = new Set(['owner', 'editor', 'action_responsible']);

function findReport(account, id) {
  return storage
    .read('reports')
    .find((row) => row.accountId === account.id && row.id === id);
}

function resolveAssignee(reqAccount, input) {
  const ownerUserId = input.ownerUserId || null;
  if (!ownerUserId) {
    if (input.requireTeamAssignee) {
      throw new DomainError(
        'Selecione uma pessoa ativa da equipe como responsável pela medida.',
      );
    }
    return input;
  }

  const rootId = reqAccount.workspaceId || reqAccount.id;
  const assignee = storage.read('accounts').find(
    (account) =>
      account.id === ownerUserId &&
      (account.organizationId || account.id) === rootId &&
      !account.disabled &&
      ASSIGNABLE_ROLES.has(account.role || 'owner'),
  );
  if (!assignee) {
    throw new DomainError(
      'Selecione uma pessoa ativa da equipe com permissão para receber medidas.',
    );
  }
  return { ...input, owner: assignee.name, ownerUserId: assignee.id };
}

function assertActionOwnerAccess(reqAccount, action) {
  if (reqAccount.role === 'action_responsible' && action.ownerUserId !== reqAccount.userId) {
    throw new DomainError('Esta medida não está atribuída a você.', 403);
  }
}

function createAction(reqAccount, data, input) {
  const assessment = repo.find(data.assessments, input.assessmentId);
  const fields = validateAction(resolveAssignee(reqAccount, input), assessment);

  const source = input.aiSourceId
    ? data.aiHistory.find(
        (row) =>
          row.id === input.aiSourceId &&
          row.reportId === assessment.reportId &&
          row.suggestion,
      )
    : null;
  if (input.aiSourceId && !source) {
    throw new DomainError('Proposta de IA não corresponde à avaliação.');
  }

  const row = repo.create({
    ...fields,
    aiSourceId: source?.id || null,
    evidence: [],
  });
  data.actions.push(row);

  if (row.ownerUserId) {
    notificationService.queueInWorkspace(data, {
      key: `action-assigned:${row.id}:${row.ownerUserId}`,
      type: 'action_assigned',
      userId: row.ownerUserId,
      actionId: row.id,
    });
  }
  return row;
}

function updateAction(reqAccount, data, actionId, input) {
  const row = repo.find(data.actions, actionId);
  const previousOwnerUserId = row.ownerUserId || null;
  const previousStatus = row.status;

  const nextOwnerUserId =
    input.ownerUserId !== undefined ? input.ownerUserId : row.ownerUserId;
  const resolvedInput = nextOwnerUserId && nextOwnerUserId !== previousOwnerUserId
    ? resolveAssignee(reqAccount, { ...input, ownerUserId: nextOwnerUserId })
    : nextOwnerUserId
      ? { ...input, ownerUserId: nextOwnerUserId, owner: input.owner || row.owner }
      : input;

  const fields = validateAction(
    { ...resolvedInput, assessmentId: row.assessmentId },
    repo.find(data.assessments, row.assessmentId),
    row,
  );

  if (fields.implementationRecord && !row.implementationRecord) {
    fields.implementationRecord.actor = reqAccount.name;
    fields.implementationRecord.recordedAt =
      fields.implementationRecord.recordedAt || new Date().toISOString();
  }

  const updated = repo.update(row, fields, input.version);
  if (updated.ownerUserId && updated.ownerUserId !== previousOwnerUserId) {
    updated.ownerRemoved = false;
    notificationService.queueInWorkspace(data, {
      key: `action-assigned:${updated.id}:${updated.ownerUserId}:${updated.version}`,
      type: 'action_assigned',
      userId: updated.ownerUserId,
      actionId: updated.id,
    });
  }
  if (updated.status === 'effective' && previousStatus !== 'effective' && updated.ownerUserId) {
    notificationService.queueInWorkspace(data, {
      key: `action-thanks:${updated.id}:${updated.version}`,
      type: 'action_thanks',
      userId: updated.ownerUserId,
      actionId: updated.id,
    });
  }
  return updated;
}

function startAction(reqAccount, data, actionId, version) {
  const row = repo.find(data.actions, actionId);
  assertActionOwnerAccess(reqAccount, row);
  if (!['planned', 'ineffective'].includes(row.status)) {
    throw new DomainError('Esta medida não pode ser iniciada nesta etapa.', 409);
  }
  return repo.update(row, { status: 'in_progress' }, version);
}

function recordImplementation(reqAccount, data, actionId, input) {
  const row = repo.find(data.actions, actionId);
  assertActionOwnerAccess(reqAccount, row);
  if (row.status !== 'in_progress') {
    throw new DomainError('Inicie a execução antes de registrar a implantação.', 409);
  }

  const completedAt = dateOnly(input.completedAt, 'a data da execução');
  if (completedAt > today()) {
    throw new DomainError('A data da execução não pode estar no futuro.');
  }
  const description = required(input.description, 'uma breve descrição da execução', 1000);
  const url = text(input.url, 1000);
  if (url) {
    try {
      if (new URL(url).protocol !== 'https:') throw new Error();
    } catch {
      throw new DomainError('Informe um link HTTPS válido.');
    }
  }

  const result = repo.update(
    row,
    {
      status: 'implemented',
      implementationRecord: {
        completedAt,
        description,
        url: url || null,
        actor: reqAccount.name,
        actorId: reqAccount.userId,
        recordedAt: new Date().toISOString(),
      },
    },
    input.version,
  );
  result.implementationRecord = { ...result.implementationRecord };
  return result;
}

function addEvidence(reqAccount, data, actionId, input) {
  const row = repo.find(data.actions, actionId);
  assertActionOwnerAccess(reqAccount, row);
  if (['effective', 'ineffective', 'cancelled'].includes(row.status)) {
    throw new DomainError('Ação encerrada não recebe novas evidências.', 409);
  }
  const url = text(input.url, 1000);
  if (url) {
    try {
      if (new URL(url).protocol !== 'https:') throw new Error();
    } catch {
      throw new DomainError('Informe um link HTTPS válido.');
    }
  }
  const evidence = repo.create({
    description: required(input.description, 'a descrição da evidência'),
    url,
    actor: reqAccount.name,
  });
  return repo.update(row, { evidence: [...row.evidence, evidence] }, input.version);
}

function linkMeasurement(reqAccount, data, actionId, reportId, version) {
  const row = repo.find(data.actions, actionId);
  const assessment = repo.find(data.assessments, row.assessmentId);
  if (row.reviewDate > today()) {
    throw new DomainError('Aguarde a data de acompanhamento prevista para avaliar o resultado.');
  }

  const baseline = findReport(reqAccount, assessment.reportId);
  const measurement = findReport(reqAccount, reportId);
  const comparison = compareReports(measurement, baseline);
  if (!comparison.comparable) throw new DomainError(comparison.reason);

  const factorDelta = comparison.factors.find((factor) => factor.key === assessment.factor)?.delta;
  const legacyEvidence = row.evidence?.find((item) => text(item.description));
  const actionForEval = row.implementationRecord?.completedAt
    ? row
    : legacyEvidence
      ? {
          ...row,
          implementationRecord: {
            description: legacyEvidence.description,
            completedAt: (legacyEvidence.createdAt || row.updatedAt || row.createdAt || new Date().toISOString()).slice(0, 10),
          },
        }
      : row;

  const evaluated = actionAutomationService.evaluateAction(
    actionForEval,
    assessment,
    measurement,
    baseline,
    { allowSameDayReport: true },
  );
  if (!evaluated?.comparable) {
    throw new DomainError(evaluated?.reason || 'Registre a execução antes de avaliar o resultado.');
  }

  const outcomePayload = {
    ...evaluated,
    efficacyStatus: evaluated.outcome,
    source: 'manual_cycle_link',
    causalClaim: false,
    alertNeeded: evaluated.outcome === 'worsened',
  };

  const nextStatus = evaluated.shouldAutoComplete
    ? 'effective'
    : evaluated.outcome === 'worsened'
      ? 'ineffective'
      : row.status;

  const updated = repo.update(
    row,
    {
      status: nextStatus,
      measurementReportId: measurement.id,
      measurementDelta: factorDelta,
      reviewOutcome: outcomePayload,
      measurementHistory: [...(row.measurementHistory || []), outcomePayload],
    },
    version,
  );

  if (updated.status === 'effective' && updated.ownerUserId) {
    notificationService.queueInWorkspace(data, {
      key: `action-thanks:${updated.id}:${measurement.id}`,
      type: 'action_thanks',
      userId: updated.ownerUserId,
      actionId: updated.id,
      reportId: measurement.id,
    });
  }
  if (evaluated.outcome === 'worsened') {
    notificationService.queueTeamAlertInWorkspace(data, reqAccount.id, {
      key: `action-worsened:${updated.id}:${measurement.id}`,
      actionId: updated.id,
      reportId: measurement.id,
    });
  }
  return updated;
}

module.exports = {
  createAction,
  updateAction,
  startAction,
  recordImplementation,
  addEvidence,
  linkMeasurement,
};
