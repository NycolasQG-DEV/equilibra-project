const express = require('express');
const { read, write, writeMany } = require('../config/equilibraStorage');
const { derive: passwordHash, verify: validPassword } = require('../services/passwordService');
const { createRateLimiter } = require('../config/rateLimiter');
const {
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
} = require('../config/rateLimiter');
const { createSession, revokeSession } = require('../services/sessionService');
const {
  id,
  hash,
  clean,
  fail,
  email,
  validEmail,
  extractToken,
  ensureGeneralGroup,
  currentAccount,
  protectedRoute,
  publicAccount,
  parseHttpsUrl,
} = require('./shared/authContext');

const router = express.Router();
const registrationRateLimiter = createRateLimiter({
  maxRequests: 8,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => `register:${req.ip || 'unknown'}:${email(req.body?.email) || 'invalid'}`,
  message: 'Muitas tentativas de cadastro para este e-mail. Aguarde alguns minutos e tente novamente.',
});

router.get('/auth/invite-info', (req, res) => {
  const token = req.query.token;
  if (!token || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return fail(res, 400, 'Convite inválido ou expirado.');
  }
  const tokenH = hash(token);
  const workspace = read('management').find((row) =>
    (row.invitations || []).some(
      (item) => item.tokenHash === tokenH && !item.usedAt && item.expiresAt > Date.now()
    )
  );
  const invitation = workspace?.invitations.find(
    (item) => item.tokenHash === tokenH && !item.usedAt && item.expiresAt > Date.now()
  );
  if (!invitation) return fail(res, 404, 'Convite não encontrado ou já expirado.');
  const org = read('accounts').find((a) => a.id === workspace.id);
  res.json({
    email: invitation.email,
    role: invitation.role,
    company: org?.company || 'Equilibra',
    expiresAt: invitation.expiresAt,
  });
});

router.post('/auth/register', registrationRateLimiter, (req, res) => {
  const name = clean(req.body.name);
  let company = clean(req.body.company);
  const address = email(req.body.email);
  const password = req.body.password;
  const accounts = read('accounts');

  let invitation;
  let workspace;
  if (req.body.invitationToken) {
    if (
      typeof req.body.invitationToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(req.body.invitationToken)
    ) {
      return fail(res, 400, 'Convite inválido ou expirado.');
    }
    const tokenH = hash(req.body.invitationToken);
    workspace = read('management').find((row) =>
      (row.invitations || []).some(
        (item) =>
          item.tokenHash === tokenH &&
          !item.usedAt &&
          item.expiresAt > Date.now() &&
          email(item.email) === address
      )
    );
    invitation = workspace?.invitations.find(
      (item) =>
        item.tokenHash === tokenH &&
        email(item.email) === address &&
        !item.usedAt &&
        item.expiresAt > Date.now()
    );
    if (!invitation) return fail(res, 400, 'Convite inválido ou expirado.');
    if (!company && workspace) {
      const org = accounts.find((a) => a.id === workspace.id);
      company = org?.company || 'Equilibra';
    }
  }

  if (
    !name ||
    !company ||
    !validEmail(address) ||
    typeof password !== 'string' ||
    password.length < 10 ||
    password.length > 128
  ) {
    return fail(
      res,
      400,
      'Informe nome, empresa, e-mail válido e senha com 10 a 128 caracteres.'
    );
  }

  const tenantId = workspace?.id;
  if (tenantId && accounts.some((item) => email(item.email) === address && (item.organizationId || item.id) === tenantId)) {
    return fail(res, 409, 'E-mail já cadastrado nesta empresa.');
  }

  const account = {
    id: id(),
    name,
    company,
    email: address,
    passwordHash: passwordHash(password),
    role: invitation?.role || 'owner',
    ...(invitation ? { jobTitle: invitation.jobTitle || '' } : {}),
    ...(workspace ? { organizationId: workspace.id } : {}),
    acceptedTermsAt: req.body.acceptedTerms ? new Date().toISOString() : null,
    createdAt: new Date().toISOString(),
  };
  accounts.push(account);

  if (invitation) {
    const allManagement = read('management');
    const state = allManagement.find((row) => row.id === workspace.id);
    state.invitations.find((row) => row.id === invitation.id).usedAt = new Date().toISOString();
    writeMany({ accounts, management: allManagement });
    require('../repositories/managementRepository').transaction(
      { id: workspace.id, userId: account.id, name },
      'team.joined',
      () => ({ id: account.id })
    );
  } else {
    write('accounts', accounts);
  }

  ensureGeneralGroup(workspace?.id || account.id);
  const token = createSession(account.id, res);
  res.status(201).json({
    ...publicAccount(currentAccount({ headers: { cookie: `equilibra_session=${token}` } })),
    token,
  });
});

router.post('/auth/login', (req, res) => {
  const address = email(req.body.email);
  const key = `${req.ip}:${address}`;
  if (!checkLoginAllowed(key)) {
    return fail(res, 429, 'Muitas tentativas. Tente novamente em 15 minutos.');
  }
  const password = req.body.password;
  const matches = read('accounts').filter((item) =>
    email(item.email) === address && !item.disabled && typeof password === 'string' &&
    password.length <= 128 && validPassword(password, item.passwordHash)
  );
  if (!matches.length) {
    recordLoginFailure(key);
    return fail(res, 401, 'E-mail ou senha incorretos.');
  }
  const requestedId = clean(req.body.accountId, 80);
  const account = requestedId ? matches.find((item) => item.id === requestedId) : matches[0];
  if (!account) return fail(res, 400, 'Seleção de empresa inválida.');
  if (matches.length > 1 && !requestedId) {
    return res.status(409).json({
      error: 'Esta senha acessa mais de uma empresa. Escolha onde deseja entrar.',
      accounts: matches.map((item) => ({ id: item.id, company: item.company || 'Empresa' })),
    });
  }
  clearLoginFailures(key);
  const token = createSession(account.id, res);
  res.json({
    ...publicAccount(currentAccount({ headers: { cookie: `equilibra_session=${token}` } })),
    token,
  });
});

router.get('/auth/me', (req, res) => {
  const account = currentAccount(req, res);
  res.json(account ? publicAccount(account) : null);
});

router.put('/auth/me', protectedRoute, (req, res) => {
  const name = clean(req.body.name);
  const company = req.body.company ? clean(req.body.company) : req.account.company;
  const address = req.body.email ? email(req.body.email) : req.account.email;
  if (!name || !validEmail(address)) return fail(res, 400, 'Informe seu nome e um e-mail válido.');
  const accounts = read('accounts');
  const tenantId = req.account.workspaceId || req.account.id;
  if (accounts.some((item) => item.id !== req.account.userId && email(item.email) === address && (item.organizationId || item.id) === tenantId)) {
    return fail(res, 409, 'E-mail já cadastrado nesta empresa.');
  }
  const account = accounts.find((item) => item.id === req.account.userId);
  if (!account) return fail(res, 404, 'Conta não encontrada.');

  if (req.body.avatarUrl !== undefined) {
    if (req.body.avatarUrl === null || req.body.avatarUrl === '') {
      account.avatarUrl = null;
    } else {
      const parsed = parseHttpsUrl(req.body.avatarUrl);
      if (!parsed) return fail(res, 400, 'Avatar deve ser uma URL HTTPS válida.');
      account.avatarUrl = parsed;
    }
  }

  account.name = name;
  if (req.account.role === 'owner' && req.body.company) account.company = company;
  account.email = address;
  account.updatedAt = new Date().toISOString();
  write('accounts', accounts);
  req.account = currentAccount(req);
  res.json(publicAccount(req.account));
});

router.post('/auth/avatar', protectedRoute, (req, res) => {
  const accounts = read('accounts');
  const account = accounts.find((item) => item.id === req.account.userId);
  if (!account) return fail(res, 404, 'Conta não encontrada.');
  const parsed = parseHttpsUrl(req.body.avatarUrl);
  if (parsed === undefined) return fail(res, 400, 'Avatar deve ser uma URL HTTPS válida.');
  account.avatarUrl = parsed;
  account.updatedAt = new Date().toISOString();
  write('accounts', accounts);
  req.account = currentAccount(req);
  res.json({ ok: true, account: publicAccount(req.account) });
});

router.post('/auth/logout', protectedRoute, (req, res) => {
  revokeSession(extractToken(req), res);
  res.status(204).end();
});

router.delete('/auth/me', protectedRoute, (req, res) => {
  if (req.account.role !== 'owner') {
    return fail(res, 403, 'Apenas o proprietário da conta pode excluir a organização.');
  }
  const accountId = req.account.id;
  const userId = req.account.userId;
  const allSurveys = read('surveys');
  const surveyIds = allSurveys.filter((s) => s.accountId === accountId).map((s) => s.id);

  writeMany({
    accounts: read('accounts').filter(
      (a) => a.id !== accountId && a.organizationId !== accountId && a.id !== userId
    ),
    members: read('members').filter((m) => m.accountId !== accountId),
    groups: read('groups').filter((g) => g.accountId !== accountId),
    surveys: allSurveys.filter((s) => s.accountId !== accountId),
    invitations: read('invitations').filter((i) => !surveyIds.includes(i.surveyId)),
    responses: read('responses').filter((r) => !surveyIds.includes(r.surveyId)),
    reports: read('reports').filter(
      (rp) => rp.accountId !== accountId && !surveyIds.includes(rp.surveyId)
    ),
    sessions: read('sessions').filter((s) => s.accountId !== accountId && s.accountId !== userId),
    management: read('management').filter((m) => m.id !== accountId),
  });

  res.clearCookie('equilibra_session', { path: '/' });
  res.status(204).end();
});

module.exports = router;
