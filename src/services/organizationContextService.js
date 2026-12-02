'use strict';

const { read } = require('../config/equilibraStorage');
const { normalizeOrganizationContext } = require('../domain/organizationContext');

const CONTEXT_LABELS = {
  sector: 'ramo de atuação',
  mainActivity: 'atividade principal',
  employeeRange: 'faixa de pessoas',
  workModel: 'modelo de trabalho',
  shifts: 'turnos',
  seasonality: 'sazonalidade',
  recentChanges: 'mudanças recentes',
  preventionPractices: 'práticas preventivas',
};

function hasContext(context) {
  return Object.values(context || {}).some((value) => Array.isArray(value) ? value.length > 0 : Boolean(value));
}

function redactSensitiveText(value) {
  return String(value || '')
    .replace(/[\w.+-]+@[\w.-]+\.[A-Z]{2,}/gi, '[e-mail removido]')
    .replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}[-.\s]?\d{4}/g, '[telefone removido]')
    .replace(/\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-.\s]?\d{2}\b/g, '[documento removido]')
    .replace(/\b\d{2}[.\s]?\d{3}[.\s]?\d{3}[/.\s]?\d{4}[-.\s]?\d{2}\b/g, '[documento removido]');
}

function contextRecord(value, source) {
  const context = normalizeOrganizationContext(value || {});
  for (const key of ['mainActivity', 'seasonality', 'recentChanges']) {
    context[key] = redactSensitiveText(context[key]);
  }
  for (const key of ['shifts', 'preventionPractices']) {
    context[key] = context[key].map(redactSensitiveText);
  }
  return hasContext(context) ? { context, source } : { context: null, source: null };
}

function currentOrganizationContext(account) {
  const rootId = account?.workspaceId || account?.id;
  if (!rootId) return contextRecord(null, null);
  const organizations = read('organizations');
  const organization = organizations.find((item) =>
    item.id === account.id && item.ownerAccountId === rootId && !item.disabled
  ) || organizations.find((item) => item.id === rootId && item.ownerAccountId === rootId && !item.disabled);
  if (organization?.workContext) {
    const current = contextRecord(organization.workContext, 'perfil atual da empresa');
    if (current.context) return current;
  }
  const rootAccount = read('accounts').find((item) => item.id === rootId && !item.disabled);
  return contextRecord(rootAccount?.onboardingContext, 'contexto inicial da empresa');
}

function contextForReport(accountId, report) {
  const survey = read('surveys').find((item) =>
    item.id === report?.surveyId && item.accountId === accountId
  );
  if (survey?.companyContext) {
    const snapshot = contextRecord(survey.companyContext, 'contexto registrado neste ciclo');
    if (snapshot.context) return snapshot;
  }
  const organizations = read('organizations');
  const activeOrganization = organizations.find((item) => item.id === accountId && !item.disabled);
  const rootId = activeOrganization?.ownerAccountId || accountId;
  const organization = activeOrganization || organizations.find((item) =>
    item.id === rootId && item.ownerAccountId === rootId && !item.disabled
  );
  if (organization?.workContext) {
    const current = contextRecord(organization.workContext, 'perfil atual da empresa');
    if (current.context) return current;
  }
  const rootAccount = read('accounts').find((item) => item.id === rootId && !item.disabled);
  return contextRecord(rootAccount?.onboardingContext, 'contexto inicial da empresa');
}

function contextLabels(fields) {
  return [...new Set(fields || [])]
    .filter((key) => CONTEXT_LABELS[key])
    .map((key) => CONTEXT_LABELS[key]);
}

function formatContextForPrompt(context) {
  if (!hasContext(context)) return 'Nenhum contexto organizacional foi cadastrado. Não presuma setor, atividade, turnos ou práticas.';
  return JSON.stringify(context);
}

module.exports = {
  CONTEXT_LABELS,
  contextLabels,
  redactSensitiveText,
  currentOrganizationContext,
  contextForReport,
  formatContextForPrompt,
  hasContext,
};
