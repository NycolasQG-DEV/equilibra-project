const express = require('express');
const { read, write, writeMany } = require('../config/equilibraStorage');
const { id, clean, fail, scoped, protectedRoute } = require('./shared/authContext');

const router = express.Router();

function groupFields(req, accountId) {
  const name = clean(req.body.name);
  const memberIds = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds)] : [];
  const validMembers = scoped('members', accountId);
  if (!name || memberIds.some((memberId) => !validMembers.some((item) => item.id === memberId))) {
    return null;
  }
  const gheCode = clean(req.body.gheCode, 40) || null;
  const sector = clean(req.body.sector, 120) || null;
  const roles = Array.isArray(req.body.roles)
    ? req.body.roles.map((r) => clean(r, 80)).filter(Boolean).slice(0, 30)
    : typeof req.body.roles === 'string' && req.body.roles.trim()
      ? req.body.roles.split(',').map((r) => clean(r, 80)).filter(Boolean).slice(0, 30)
      : [];
  const workstationDescription = clean(req.body.workstationDescription, 500) || null;
  return { name, memberIds, gheCode, sector, roles, workstationDescription };
}

router.get('/groups', protectedRoute, (req, res) => res.json(scoped('groups', req.account.id)));

router.get('/groups/:id', protectedRoute, (req, res) => {
  const group = scoped('groups', req.account.id).find((item) => item.id === req.params.id);
  if (!group) return fail(res, 404, 'Grupo não encontrado.');
  res.json(group);
});

router.post('/groups', protectedRoute, (req, res) => {
  const fields = groupFields(req, req.account.id);
  if (!fields) return fail(res, 400, 'Informe nome do grupo.');
  const groups = read('groups');
  if (
    groups.some(
      (item) =>
        item.accountId === req.account.id && item.name.toLowerCase() === fields.name.toLowerCase()
    )
  ) {
    return fail(res, 409, 'Grupo com este nome já existe.');
  }
  const color =
    typeof req.body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.color)
      ? req.body.color
      : null;
  const group = {
    id: id(),
    accountId: req.account.id,
    ...fields,
    color,
    createdAt: new Date().toISOString(),
  };
  groups.push(group);
  write('groups', groups);
  res.status(201).json(group);
});

router.put('/groups/:id', protectedRoute, (req, res) => {
  const groups = read('groups');
  const group = groups.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!group) return fail(res, 404, 'Grupo não encontrado.');
  if (group.isDefault) return fail(res, 409, 'O grupo Geral é automático e não pode ser editado.');
  const fields = groupFields(req, req.account.id);
  if (!fields) return fail(res, 400, 'Informe nome do grupo.');
  if (
    groups.some(
      (item) =>
        item.id !== group.id &&
        item.accountId === req.account.id &&
        item.name.toLowerCase() === fields.name.toLowerCase()
    )
  ) {
    return fail(res, 409, 'Grupo com este nome já existe.');
  }
  const color =
    typeof req.body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.color)
      ? req.body.color
      : group.color || null;
  Object.assign(group, fields, { color });
  write('groups', groups);
  res.json(group);
});

router.delete('/groups/:id', protectedRoute, (req, res) => {
  const groups = read('groups');
  const group = groups.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!group) return fail(res, 404, 'Grupo não encontrado.');
  if (group.isDefault) return fail(res, 409, 'O grupo Geral é automático e não pode ser excluído.');
  const surveys = scoped('surveys', req.account.id);
  if (
    surveys.some((s) => (s.groupIds || [s.groupId]).includes(group.id) && s.status === 'open')
  ) {
    return fail(res, 409, 'Não é possível excluir um grupo com pesquisa em andamento.');
  }
  const nextGroups = groups.filter((item) => item.id !== group.id);
  const members = read('members');
  let membersChanged = false;
  for (const m of members) {
    if (
      m.accountId === req.account.id &&
      Array.isArray(m.groupIds) &&
      m.groupIds.includes(group.id)
    ) {
      m.groupIds = m.groupIds.filter((gid) => gid !== group.id);
      membersChanged = true;
    }
  }
  if (membersChanged) writeMany({ groups: nextGroups, members });
  else write('groups', nextGroups);
  res.status(204).end();
});

module.exports = router;
