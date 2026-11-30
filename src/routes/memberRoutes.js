const express = require('express');
const { read, write, writeMany } = require('../config/equilibraStorage');
const { encryptPhone, decryptPhone } = require('../config/identityCrypto');
const {
  createTemplate,
  parseImport,
  validateImport,
  validPhone,
  phoneKey,
} = require('../services/memberImport');
const {
  id,
  clean,
  fail,
  email,
  validEmail,
  scoped,
  publicMember,
  ensureGeneralGroup,
  addToGroups,
  protectedRoute,
} = require('./shared/authContext');

const router = express.Router();

router.post('/members/sync', protectedRoute, (req, res) => {
  const incoming = Array.isArray(req.body?.members) ? req.body.members : null;
  if (!incoming) return fail(res, 400, 'Envie uma lista em "members".');
  const members = read('members');
  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const row of incoming.slice(0, 500)) {
    const name = clean(row.name, 120);
    const addr = row.email ? email(row.email) : '';
    const phone = row.phone ? clean(row.phone, 22) : '';
    const registration = clean(row.registration, 50);
    if (!name && !addr) {
      skipped++;
      continue;
    }
    if (addr && !validEmail(addr)) {
      skipped++;
      continue;
    }
    const existing = members.find(
      (m) =>
        m.accountId === req.account.id &&
        ((addr && m.email === addr) || (registration && m.registration === registration))
    );
    if (existing) {
      if (name) existing.name = name;
      if (addr) existing.email = addr;
      if (phone && validPhone(phone)) existing.phone = encryptPhone(phone);
      if (registration) existing.registration = registration;
      existing.updatedAt = new Date().toISOString();
      updated++;
    } else {
      members.push({
        id: id(),
        accountId: req.account.id,
        name,
        email: addr,
        phone: phone && validPhone(phone) ? encryptPhone(phone) : '',
        registration,
        createdAt: new Date().toISOString(),
      });
      created++;
    }
  }
  write('members', members);
  ensureGeneralGroup(req.account.id);
  res.json({ created, updated, skipped });
});

router.get('/members', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') return res.json([]);
  const all = scoped('members', req.account.id).map(publicMember);
  if (req.query.page || req.query.limit) {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 500));
    const start = (page - 1) * limit;
    return res.json({ total: all.length, page, limit, data: all.slice(start, start + limit) });
  }
  res.json(all);
});

router.post('/members', protectedRoute, (req, res) => {
  const name = clean(req.body.name, 120);
  const address = req.body.email ? email(req.body.email) : '';
  const phone = req.body.phone ? clean(req.body.phone, 22) : '';
  if (!name && !address) return fail(res, 400, 'Informe ao menos o nome ou e-mail da pessoa.');
  if (address && !validEmail(address)) return fail(res, 400, 'Informe um e-mail válido.');
  if (phone && !validPhone(phone)) {
    return fail(res, 400, 'Informe um telefone válido com DDD (ex: 11987654321).');
  }
  const members = read('members');
  if (address && members.some((item) => item.accountId === req.account.id && item.email === address)) {
    return fail(res, 409, 'Pessoa já cadastrada com este e-mail.');
  }
  if (
    phone &&
    members.some(
      (item) =>
        item.accountId === req.account.id &&
        decryptPhone(item.phone) &&
        phoneKey(decryptPhone(item.phone)) === phoneKey(phone)
    )
  ) {
    return fail(res, 409, 'Pessoa já cadastrada com este telefone.');
  }
  const registration = clean(req.body.registration, 50);
  const member = {
    id: id(),
    accountId: req.account.id,
    name,
    email: address,
    phone: encryptPhone(phone),
    registration,
    createdAt: new Date().toISOString(),
  };
  members.push(member);
  write('members', members);
  if (Array.isArray(req.body.groupIds)) {
    const groups = read('groups');
    for (const g of groups) {
      if (
        g.accountId === req.account.id &&
        !g.isDefault &&
        req.body.groupIds.includes(g.id) &&
        !g.memberIds.includes(member.id)
      ) {
        g.memberIds.push(member.id);
      }
    }
    write('groups', groups);
    ensureGeneralGroup(req.account.id);
  } else {
    addToGroups(req.account.id, [member.id], req.body.groupId);
  }
  res.status(201).json(publicMember(member));
});

router.put('/members/:id', protectedRoute, (req, res) => {
  const members = read('members');
  const member = members.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!member) return fail(res, 404, 'Pessoa não encontrada.');
  const name = clean(req.body.name, 120);
  const address = req.body.email ? email(req.body.email) : '';
  const phone = req.body.phone ? clean(req.body.phone, 25) : '';
  if (!name && !address) return fail(res, 400, 'Informe ao menos o nome ou e-mail da pessoa.');
  if (address && !validEmail(address)) return fail(res, 400, 'Informe um e-mail válido.');
  if (
    address &&
    members.some(
      (item) => item.id !== member.id && item.accountId === req.account.id && item.email === address
    )
  ) {
    return fail(res, 409, 'E-mail já cadastrado.');
  }

  let updatedPhone = member.phone;
  if (phone) {
    const currentDecrypted = decryptPhone(member.phone);
    if (
      phone !== currentDecrypted &&
      (!currentDecrypted || phoneKey(phone) !== phoneKey(currentDecrypted))
    ) {
      if (!validPhone(phone)) {
        return fail(res, 400, 'Informe um telefone válido com DDD (ex: 11987654321).');
      }
      if (
        members.some(
          (item) =>
            item.id !== member.id &&
            item.accountId === req.account.id &&
            decryptPhone(item.phone) &&
            phoneKey(decryptPhone(item.phone)) === phoneKey(phone)
        )
      ) {
        return fail(res, 409, 'Telefone já cadastrado.');
      }
      updatedPhone = encryptPhone(phone);
    }
  }

  const registration = clean(req.body.registration, 50);
  Object.assign(member, { name, email: address, phone: updatedPhone, registration });
  write('members', members);

  if (Array.isArray(req.body.groupIds)) {
    const groups = read('groups');
    for (const g of groups) {
      if (g.accountId === req.account.id && !g.isDefault) {
        const shouldBeIn = req.body.groupIds.includes(g.id);
        const isIn = g.memberIds.includes(member.id);
        if (shouldBeIn && !isIn) g.memberIds.push(member.id);
        else if (!shouldBeIn && isIn) {
          g.memberIds = g.memberIds.filter((mId) => mId !== member.id);
        }
      }
    }
    write('groups', groups);
    ensureGeneralGroup(req.account.id);
  } else if (req.body.groupId !== undefined) {
    addToGroups(req.account.id, [member.id], req.body.groupId);
  }
  res.json(publicMember(member));
});

router.delete('/members/:id', protectedRoute, (req, res) => {
  const members = read('members');
  const member = members.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!member) return fail(res, 404, 'Pessoa não encontrada.');
  const nextMembers = members.filter((item) => item.id !== member.id);
  const groups = read('groups');
  for (const group of groups) {
    if (group.accountId === req.account.id) {
      group.memberIds = group.memberIds.filter((mId) => mId !== member.id);
    }
  }
  writeMany({ members: nextMembers, groups });
  res.status(204).end();
});

router.delete('/members', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem excluir colaboradores.');
  }
  const ids = req.body && req.body.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return fail(res, 400, 'Informe os IDs dos colaboradores a excluir.');
  }
  const members = read('members');
  const toDelete = members.filter((m) => ids.includes(m.id) && m.accountId === req.account.id);
  if (toDelete.length === 0) return fail(res, 404, 'Nenhum colaborador encontrado para exclusão.');

  const deletedIds = toDelete.map((m) => m.id);
  const nextMembers = members.filter(
    (m) => !(deletedIds.includes(m.id) && m.accountId === req.account.id)
  );
  const groups = read('groups');
  for (const group of groups) {
    if (group.accountId === req.account.id) {
      group.memberIds = group.memberIds.filter((mId) => !deletedIds.includes(mId));
    }
  }
  writeMany({ members: nextMembers, groups });
  res.json({ ok: true, deleted: deletedIds.length });
});

router.get('/members/template', protectedRoute, async (_req, res) => {
  const buffer = await createTemplate();
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': 'attachment; filename="equilibra-pessoas.xlsx"',
    'Content-Length': String(buffer.length),
  });
  res.send(Buffer.from(buffer));
});

async function reviewImport(req, accountId) {
  const rows = await parseImport(req.body?.fileName, req.body?.base64);
  return validateImport(rows, scoped('members', accountId).map(publicMember));
}

router.post('/members/import/preview', protectedRoute, async (req, res) => {
  try {
    res.json(await reviewImport(req, req.account.id));
  } catch (error) {
    return fail(res, 400, error.message);
  }
});

router.post('/members/import', protectedRoute, async (req, res) => {
  let review;
  try {
    review = await reviewImport(req, req.account.id);
  } catch (error) {
    return fail(res, 400, error.message);
  }
  if (review.invalid) {
    return res
      .status(422)
      .json({ error: 'Corrija as linhas indicadas antes de importar.', ...review });
  }
  const accountId = req.account.id;
  const members = read('members');
  const groups = read('groups');
  try {
    const limits = require('../services/entitlementService');
    limits.limit(accountId, 'members', review.valid);
    const existingNames = new Set(
      groups
        .filter((row) => row.accountId === accountId)
        .map((row) => row.name.toLocaleLowerCase('pt-BR'))
    );
    const addedNames = new Set(
      review.rows
        .map((row) => row.group.toLocaleLowerCase('pt-BR'))
        .filter((name) => name !== 'geral' && !existingNames.has(name))
    );
    limits.limit(accountId, 'groups', addedNames.size);
  } catch (error) {
    return fail(res, error.status || 400, error.message);
  }

  let groupsCreated = 0;
  for (const row of review.rows) {
    const member = {
      id: id(),
      accountId,
      name: row.name,
      email: row.email,
      phone: encryptPhone(row.phone),
      createdAt: new Date().toISOString(),
    };
    members.push(member);
    if (row.group.toLocaleLowerCase('pt-BR') === 'geral') continue;
    let group = groups.find(
      (item) =>
        item.accountId === accountId &&
        item.name.toLocaleLowerCase('pt-BR') === row.group.toLocaleLowerCase('pt-BR')
    );
    if (!group) {
      group = {
        id: id(),
        accountId,
        name: row.group,
        memberIds: [],
        createdAt: new Date().toISOString(),
      };
      groups.push(group);
      groupsCreated++;
    }
    group.memberIds.push(member.id);
  }
  writeMany({ members, groups });
  ensureGeneralGroup(accountId);
  res.status(201).json({ imported: review.valid, groupsCreated });
});

router.get('/members/:id', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') return fail(res, 403, 'Acesso restrito a administradores.');
  const member = scoped('members', req.account.id).find((item) => item.id === req.params.id);
  if (!member) return fail(res, 404, 'Pessoa não encontrada.');
  res.json(publicMember(member));
});

module.exports = router;
