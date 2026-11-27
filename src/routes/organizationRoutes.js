const express = require('express');
const { read, write } = require('../config/equilibraStorage');
const { id, clean, fail, ensureGeneralGroup, protectedRoute } = require('./shared/authContext');

const router = express.Router();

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
  const cnpj = clean(req.body.cnpj, 20).replace(/\D/g, '');
  const cnae = clean(req.body.cnae, 20);
  const riskGrade = Math.min(4, Math.max(1, Number(req.body.riskGrade) || 2));
  if (!name) return fail(res, 400, 'Informe a razão social ou nome da empresa.');
  if (cnpj && cnpj.length !== 14) return fail(res, 400, 'CNPJ deve conter 14 dígitos.');
  const rt =
    req.body.technicalResponsible && typeof req.body.technicalResponsible === 'object'
      ? {
          name: clean(req.body.technicalResponsible.name, 120),
          registry: clean(req.body.technicalResponsible.registry, 40),
          uf: clean(req.body.technicalResponsible.uf, 4).toUpperCase(),
        }
      : null;
  const orgs = read('organizations');
  if (cnpj && orgs.some((o) => o.ownerAccountId === rootId && o.cnpj === cnpj && !o.disabled)) {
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
    const cnpj = clean(req.body.cnpj, 20).replace(/\D/g, '');
    if (cnpj && cnpj.length !== 14) return fail(res, 400, 'CNPJ deve conter 14 dígitos.');
    org.cnpj = cnpj;
  }
  if (req.body.cnae !== undefined) org.cnae = clean(req.body.cnae, 20);
  if (req.body.riskGrade !== undefined) {
    org.riskGrade = Math.min(4, Math.max(1, Number(req.body.riskGrade) || 2));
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
