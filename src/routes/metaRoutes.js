const express = require('express');
const { read, write } = require('../config/equilibraStorage');
const { FACTORS, TEMPLATES, REFERENCES } = require('../domain/instruments');
const {
  MIN_RESULTS,
  clean,
  fail,
  currentAccount,
  protectedRoute,
  publicAccount,
} = require('./shared/authContext');

const router = express.Router();

router.get('/meta', protectedRoute, (req, res) =>
  res.json({
    factors: FACTORS,
    models: TEMPLATES.filter((row) => row.available !== false).map((row) => row.name),
    templates: TEMPLATES,
    references: REFERENCES,
    collectionChannel: 'web',
    minResults: MIN_RESULTS,
    account: { companyName: req.account?.company || '' },
  })
);

router.put('/meta/account', protectedRoute, (req, res) => {
  const accounts = read('accounts');
  const org = accounts.find((item) => item.id === req.account.billingAccountId);
  if (!org) return fail(res, 404, 'Conta da empresa não encontrada.');

  if (req.body.companyName || req.body.company) {
    const companyName = clean(req.body.companyName || req.body.company);
    if (!companyName) return fail(res, 400, 'Informe o nome da empresa.');
    org.company = companyName;
    const user = accounts.find((item) => item.id === req.account.userId);
    if (user && user.id !== org.id) {
      user.company = companyName;
      user.updatedAt = new Date().toISOString();
    }
  }

  org.updatedAt = new Date().toISOString();
  write('accounts', accounts);
  req.account = currentAccount(req);
  res.json({ ok: true, account: publicAccount(req.account) });
});

module.exports = router;
