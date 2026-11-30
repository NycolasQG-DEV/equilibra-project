const crypto = require('node:crypto');
const { read, write } = require('../../config/equilibraStorage');
const { decryptPhone } = require('../../config/identityCrypto');
const { findActiveSession, maybeRotateSession } = require('../../services/sessionService');

const MIN_RESULTS = 5;
const id = () => crypto.randomUUID();
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const clean = (value, max = 120) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const fail = (res, status, error) => res.status(status).json({ error });
const email = (value) => clean(value, 254).toLowerCase();
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const scoped = (name, accountId) => read(name).filter((item) => item.accountId === accountId);
const publicMember = (member) => ({ ...member, phone: decryptPhone(member.phone) });

function extractToken(req) {
  return (
    (req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('equilibra_session='))
      ?.split('=')[1] ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null)
  );
}

function ensureGeneralGroup(accountId) {
  const groups = read('groups');
  const memberIds = scoped('members', accountId).map((item) => item.id);
  let general = groups.find(
    (item) => item.accountId === accountId && item.name.toLocaleLowerCase('pt-BR') === 'geral'
  );
  if (!general) {
    general = {
      id: id(),
      accountId,
      name: 'Geral',
      memberIds,
      isDefault: true,
      createdAt: new Date().toISOString(),
    };
    groups.push(general);
    write('groups', groups);
  } else {
    const complete =
      memberIds.length === general.memberIds.length &&
      memberIds.every((memberId) => general.memberIds.includes(memberId));
    if (!complete || !general.isDefault) {
      general.memberIds = memberIds;
      general.isDefault = true;
      write('groups', groups);
    }
  }
  return general;
}

function addToGroups(accountId, memberIds, groupId) {
  const general = ensureGeneralGroup(accountId);
  if (!groupId) return general;
  const groups = read('groups');
  const group = groups.find(
    (item) => item.id === groupId && item.accountId === accountId && !item.isDefault
  );
  if (group) {
    group.memberIds = [...new Set([...group.memberIds, ...memberIds])];
    write('groups', groups);
  }
  return general;
}

function currentAccount(req, res = null) {
  const token = extractToken(req);
  if (!token) return null;
  const session = findActiveSession(token);
  const actor =
    session && read('accounts').find((item) => item.id === session.accountId && !item.disabled);
  if (!actor) return null;
  if (res) maybeRotateSession(session, res);

  const rootId = actor.organizationId || actor.id;
  const organization = read('accounts').find((item) => item.id === rootId);
  if (!organization || organization.disabled) return null;

  const requestedOrgId = clean(
    (typeof req.get === 'function'
      ? req.get('x-organization-id')
      : req.headers?.['x-organization-id']) || '',
    80
  );
  let activeOrg = null;
  if (requestedOrgId && requestedOrgId !== rootId) {
    activeOrg =
      read('organizations').find(
        (item) => item.id === requestedOrgId && item.ownerAccountId === rootId && !item.disabled
      ) || null;
  }

  return {
    ...actor,
    id: activeOrg ? activeOrg.id : rootId,
    billingAccountId: rootId,
    userId: actor.id,
    role: actor.role || 'owner',
    company: activeOrg ? activeOrg.name : organization.company,
    organization: activeOrg,
    onboardingContext: organization.onboardingContext || null,
    onboardingComplete: Boolean(organization.onboardingComplete || organization.onboardingContext?.completedAt),
    avatarUrl: actor.avatarUrl || organization.avatarUrl || null,
  };
}

function protectedRoute(req, res, next) {
  req.account = currentAccount(req, res);
  if (!req.account) return fail(res, 401, 'Entre na sua conta.');
  const personalRoute = req.path.startsWith('/auth/') || req.path === '/account/password';
  if (
    req.account.role === 'viewer' &&
    !['GET', 'HEAD'].includes(req.method) &&
    !personalRoute
  ) {
    return fail(res, 403, 'Seu acesso permite somente consulta.');
  }
  if (
    req.account.role !== 'owner' &&
    !['GET', 'HEAD'].includes(req.method) &&
    /^\/(members|groups)/.test(req.path)
  ) {
    return fail(res, 403, 'Somente o administrador gerencia pessoas e grupos.');
  }
  ensureGeneralGroup(req.account.id);
  try {
    require('../../services/entitlementService').check(req);
  } catch (error) {
    return fail(res, error.status || 400, error.message);
  }
  next();
}

const publicAccount = (account) => ({
  id: account.id,
  userId: account.userId || account.id,
  name: account.name,
  company: account.company,
  email: account.email,
  role: account.role || 'owner',
  avatarUrl: account.avatarUrl || null,
  onboardingContext: account.onboardingContext || null,
  onboardingComplete: Boolean(account.onboardingComplete || account.onboardingContext?.completedAt),
});

function parseHttpsUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

module.exports = {
  MIN_RESULTS,
  id,
  hash,
  clean,
  fail,
  email,
  validEmail,
  scoped,
  publicMember,
  extractToken,
  ensureGeneralGroup,
  addToGroups,
  currentAccount,
  protectedRoute,
  publicAccount,
  parseHttpsUrl,
};
