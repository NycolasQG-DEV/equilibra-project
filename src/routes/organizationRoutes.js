const express = require('express');
const { read, write, writeMany } = require('../config/equilibraStorage');
const { id, clean, fail, ensureGeneralGroup, protectedRoute } = require('./shared/authContext');
const { normalizeOrganizationContext, EMPLOYEE_RANGES } = require('../domain/organizationContext');

const router = express.Router();

function validCnpj(value) {
  const cnpj = normalizeCnpj(value);
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj) || /^([A-Z0-9])\1{13}$/.test(cnpj)) return false;
  const digit = (base, weights) => {
    const sum = [...base].reduce((total, character, index) => total + (character.charCodeAt(0) - 48) * weights[index], 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const first = digit(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = digit(cnpj.slice(0, 12) + first, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj.endsWith(`${first}${second}`);
}

function normalizeCnpj(value) {
  return String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
}

router.post('/onboarding', protectedRoute, (req, res) => {
  if (req.account.role !== 'owner' || req.account.organization) {
    return fail(res, 403, 'Somente o proprietário da empresa principal pode concluir este cadastro.');
  }
  const rootId = req.account.billingAccountId || req.account.id;
  const accounts = read('accounts');
  const account = accounts.find((item) => item.id === rootId && !item.disabled);
  if (!account) return fail(res, 404, 'Conta da empresa não encontrada.');

  const companyName = clean(req.body.companyName, 140);
  const cnpj = normalizeCnpj(clean(req.body.cnpj, 20));
  const context = normalizeOrganizationContext(req.body.context);
  if (!companyName) return fail(res, 400, 'Informe o nome da empresa.');
  if (cnpj && !validCnpj(cnpj)) return fail(res, 400, 'Confira o CNPJ informado.');
  if (!context.sector || context.mainActivity.length < 20 || !EMPLOYEE_RANGES.has(context.employeeRange)) {
    return fail(res, 400, 'Informe ramo, atividade principal (mínimo 20 caracteres) e faixa de pessoas.');
  }

  const organizations = read('organizations');
  let primary = organizations.find((item) => item.id === rootId && item.ownerAccountId === rootId);
  if (!primary) {
    primary = { id: rootId, ownerAccountId: rootId, isPrimary: true, createdAt: new Date().toISOString() };
    organizations.push(primary);
  }
  if (cnpj && organizations.some((item) => item.id !== primary.id && item.ownerAccountId === rootId && normalizeCnpj(item.cnpj) === cnpj && !item.disabled)) {
    return fail(res, 409, 'Já existe uma empresa com este CNPJ.');
  }

  const now = new Date().toISOString();
  account.company = companyName;
  account.onboardingContext = { ...context, completedAt: now };
  account.onboardingComplete = true;
  account.updatedAt = now;
  Object.assign(primary, { name: companyName, cnpj, workContext: { ...context }, updatedAt: now });

  const groups = read('groups');
  const names = Array.isArray(req.body.groups)
    ? [...new Set(req.body.groups.map((name) => clean(name, 80)).filter(Boolean))].slice(0, 30)
    : [];
  if (!names.length) names.push('Geral');
  for (const name of names) {
    if (groups.some((group) => group.accountId === rootId && group.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) continue;
    groups.push({ id: id(), accountId: rootId, name, memberIds: [], isDefault: name.toLocaleLowerCase('pt-BR') === 'geral', createdAt: now });
  }
  writeMany({ accounts, organizations, groups });
  res.json({ ok: true, onboardingContext: account.onboardingContext });
});

router.get('/organizations', protectedRoute, (req, res) => {
  const rootId = req.account.billingAccountId || req.account.id;
  const orgs = read('organizations');
  let owned = orgs.filter((o) => o.ownerAccountId === rootId && !o.disabled);
  if (!owned.length) {
    const rootAcc = read('accounts').find((a) => a.id === rootId);
    const primary = {
      id: rootId,
      ownerAccountId: rootId,
      name: rootAcc?.company || req.account.company || 'Empresa Principal',
      cnpj: '',
      cnae: '',
      riskGrade: 2,
      technicalResponsible: null,
      isPrimary: true,
      createdAt: new Date().toISOString(),
    };
    orgs.push(primary);
    write('organizations', orgs);
    owned = [primary];
  }
  res.json(owned);
});

router.post('/organizations', protectedRoute, (req, res) => {
  if (req.account.role !== 'owner') {
    return fail(res, 403, 'Somente o proprietário da assinatura pode cadastrar empresas.');
  }
  if (req.account.organization) {
    return fail(res, 403, 'Retorne à empresa principal para cadastrar uma nova empresa.');
  }
  const rootId = req.account.billingAccountId || req.account.id;
  const name = clean(req.body.name, 140);
  const cnpj = normalizeCnpj(clean(req.body.cnpj, 20));
  const cnae = clean(req.body.cnae, 20);
  const riskGrade = Number(req.body.riskGrade ?? 2);
  if (!name) return fail(res, 400, 'Informe a razão social ou nome da empresa.');
  if (cnpj && !validCnpj(cnpj)) return fail(res, 400, 'Confira o CNPJ informado.');
  const workContext = normalizeOrganizationContext(req.body.workContext);
  if (!workContext.sector || workContext.mainActivity.length < 20 || !EMPLOYEE_RANGES.has(workContext.employeeRange)) {
    return fail(res, 400, 'Informe o ramo, a atividade principal (mínimo 20 caracteres) e a faixa de pessoas.');
  }
  if (!Number.isInteger(riskGrade) || riskGrade < 1 || riskGrade > 4) return fail(res, 400, 'Grau de risco deve ser um número entre 1 e 4.');
  const rt =
    req.body.technicalResponsible && typeof req.body.technicalResponsible === 'object'
      ? {
          name: clean(req.body.technicalResponsible.name, 120),
          registry: clean(req.body.technicalResponsible.registry, 40),
          uf: clean(req.body.technicalResponsible.uf, 4).toUpperCase(),
        }
      : null;
  const orgs = read('organizations');
  if (cnpj && orgs.some((o) => o.ownerAccountId === rootId && normalizeCnpj(o.cnpj) === cnpj && !o.disabled)) {
    return fail(res, 409, 'Empresa já cadastrada com este CNPJ.');
  }
  const org = {
    id: id(),
    ownerAccountId: rootId,
    name,
    cnpj,
    cnae,
    riskGrade,
    technicalResponsible: rt?.name ? rt : null,
    isPrimary: false,
    workContext,
    createdAt: new Date().toISOString(),
  };
  orgs.push(org);
  write('organizations', orgs);
  ensureGeneralGroup(org.id);
  res.status(201).json(org);
});

router.put('/organizations/:id', protectedRoute, (req, res) => {
  if (req.account.role !== 'owner') {
    return fail(res, 403, 'Somente o proprietário pode editar dados da empresa.');
  }
  const rootId = req.account.billingAccountId || req.account.id;
  const orgs = read('organizations');
  const org = orgs.find(
    (o) => o.id === req.params.id && o.ownerAccountId === rootId && !o.disabled
  );
  if (!org) return fail(res, 404, 'Empresa não encontrada.');
  if (req.body.name !== undefined) {
    const name = clean(req.body.name, 140);
    if (!name) return fail(res, 400, 'Nome da empresa não pode ficar vazio.');
    org.name = name;
  }
  if (req.body.cnpj !== undefined) {
    const cnpj = normalizeCnpj(clean(req.body.cnpj, 20));
    if (cnpj && !validCnpj(cnpj)) return fail(res, 400, 'Confira o CNPJ informado.');
    if (cnpj && orgs.some((item) => item.id !== org.id && item.ownerAccountId === rootId && normalizeCnpj(item.cnpj) === cnpj && !item.disabled)) {
      return fail(res, 409, 'Empresa já cadastrada com este CNPJ.');
    }
    org.cnpj = cnpj;
  }
  if (req.body.workContext !== undefined) {
    const workContext = normalizeOrganizationContext(req.body.workContext);
    if (!workContext.sector || workContext.mainActivity.length < 20 || !EMPLOYEE_RANGES.has(workContext.employeeRange)) {
      return fail(res, 400, 'Informe o ramo, a atividade principal (mínimo 20 caracteres) e a faixa de pessoas.');
    }
    org.workContext = workContext;
  }
  if (req.body.cnae !== undefined) org.cnae = clean(req.body.cnae, 20);
  if (req.body.riskGrade !== undefined) {
    const riskGrade = Number(req.body.riskGrade);
    if (!Number.isInteger(riskGrade) || riskGrade < 1 || riskGrade > 4) return fail(res, 400, 'Grau de risco deve ser um número entre 1 e 4.');
    org.riskGrade = riskGrade;
  }
  if (req.body.technicalResponsible !== undefined) {
    const tr = req.body.technicalResponsible;
    org.technicalResponsible =
      tr && typeof tr === 'object' && clean(tr.name, 120)
        ? {
            name: clean(tr.name, 120),
            registry: clean(tr.registry, 40),
            uf: clean(tr.uf, 4).toUpperCase(),
          }
        : null;
  }
  org.updatedAt = new Date().toISOString();
  write('organizations', orgs);
  res.json(org);
});

module.exports = router;
module.exports.validCnpj = validCnpj;
module.exports.normalizeCnpj = normalizeCnpj;
