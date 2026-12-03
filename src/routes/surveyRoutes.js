const express = require('express');
const crypto = require('node:crypto');
const { read, write } = require('../config/equilibraStorage');
const { instrumentForModel, snapshotInstrument } = require('../domain/instruments');
const {
  openSurvey,
  closeSurvey,
  reissueLinks,
  getSurveyInvitationLinks,
  getParticipation,
  extendSurvey,
} = require('../services/surveyLifecycle');
const { preflightSurveyAudience } = require('../domain/reporting');
const { MIN_RESULTS, id, hash, clean, fail, scoped, protectedRoute } = require('./shared/authContext');
const {
  publishableAggregate,
  surveySummary,
  ensureReports,
  closeExpired,
} = require('./shared/surveyHelpers');

const router = express.Router();

function validateSurveyInput(req, accountId) {
  const title = clean(req.body.title);
  if (!title) return { error: 'Informe o título da pesquisa.' };

  const cycle = clean(req.body.cycle, 80);
  if (!cycle) return { error: 'Informe o ciclo ou período da pesquisa (ex: Outubro 2026).' };

  const model = clean(req.body.model);
  if (!model || !instrumentForModel(model)) {
    return { error: 'Selecione um modelo disponível no catálogo de pesquisas.' };
  }

  const rawGroupIds = Array.isArray(req.body.groupIds)
    ? req.body.groupIds
    : req.body.groupId
      ? [req.body.groupId]
      : [];
  const accountGroups = scoped('groups', accountId);
  const groups = rawGroupIds
    .map((gid) => accountGroups.find((g) => g.id === gid))
    .filter(Boolean);
  if (groups.length === 0) {
    return { error: 'Selecione ao menos um grupo participante para a pesquisa.' };
  }

  const endsAtRaw = clean(req.body.endsAt, 40);
  const endsAtTime = new Date(endsAtRaw).getTime();
  if (!Number.isFinite(endsAtTime)) {
    return { error: 'Informe uma data e hora válida para o encerramento.' };
  }
  if (endsAtTime <= Date.now()) {
    return { error: 'A data de encerramento deve ser no futuro.' };
  }

  const startsAtRaw = clean(req.body.startsAt, 40);
  let startsAt = null;
  if (startsAtRaw) {
    const startsAtTime = new Date(startsAtRaw).getTime();
    if (Number.isFinite(startsAtTime)) startsAt = new Date(startsAtTime).toISOString();
  }

  const memberIds = [...new Set(groups.flatMap((g) => g.memberIds || []))];
  const rootId = req.account.workspaceId || accountId;
  const org = read('organizations').find((item) => item.id === accountId && !item.disabled);
  const account = read('accounts').find((item) => item.id === rootId);
  const contextSnapshot = org?.workContext || account?.onboardingContext || null;
  return {
    fields: {
      title,
      cycle,
      model,
      instrument: snapshotInstrument(model),
      collectionChannel: 'web',
      groupIds: groups.map((g) => g.id),
      groupId: groups[0].id,
      memberIds,
      companyContext: contextSnapshot ? JSON.parse(JSON.stringify(contextSnapshot)) : null,
      startsAt,
      endsAt: new Date(endsAtTime).toISOString(),
    },
  };
}

router.get('/surveys', protectedRoute, (req, res) => {
  closeExpired(req.account.id, req);
  res.json(
    scoped('surveys', req.account.id)
      .filter((item) => !item.archivedAt)
      .map((item) => surveySummary(item, req.account.id))
      .reverse()
  );
});

router.post('/surveys', protectedRoute, (req, res) => {
  const validation = validateSurveyInput(req, req.account.id);
  if (validation.error) return fail(res, 400, validation.error);
  const surveys = read('surveys');
  const survey = {
    id: id(),
    accountId: req.account.id,
    ...validation.fields,
    status: 'draft',
    createdAt: new Date().toISOString(),
  };
  surveys.push(survey);
  write('surveys', surveys);
  res.status(201).json(surveySummary(survey, req.account.id));
});

router.put('/surveys/:id', protectedRoute, (req, res) => {
  const surveys = read('surveys');
  const survey = surveys.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!survey) return fail(res, 404, 'Pesquisa não encontrada.');
  if (survey.status !== 'draft') return fail(res, 409, 'Somente rascunhos podem ser editados.');
  const validation = validateSurveyInput(req, req.account.id);
  if (validation.error) return fail(res, 400, validation.error);
  Object.assign(survey, validation.fields);
  write('surveys', surveys);
  res.json(surveySummary(survey, req.account.id));
});

router.put('/surveys/:id/dates', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem alterar datas de pesquisas.');
  }
  const surveys = read('surveys');
  const survey = surveys.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!survey) return fail(res, 404, 'Pesquisa não encontrada.');
  if (survey.status === 'closed') {
    return fail(res, 409, 'Não é possível alterar datas de uma pesquisa já encerrada.');
  }

  const { startsAt, endsAt, cycle, title, reason } = req.body || {};
  if (cycle) survey.cycle = clean(cycle, 80);
  if (title) survey.title = clean(title, 120);

  if (endsAt) {
    const endsAtTime = new Date(endsAt).getTime();
    if (!Number.isFinite(endsAtTime) || endsAtTime <= Date.now()) {
      return fail(res, 400, 'A data de encerramento deve ser no futuro.');
    }
    if (survey.status === 'open' && endsAt !== survey.endsAt) {
      survey.extensions = survey.extensions || [];
      survey.extensions.push({
        previousEndsAt: survey.endsAt,
        newEndsAt: endsAt,
        extendedAt: new Date().toISOString(),
        reason: (reason || '').trim() || 'Alteração de prazo',
      });
    }
    survey.endsAt = new Date(endsAtTime).toISOString();
  }

  if (startsAt !== undefined && survey.status === 'draft') {
    if (startsAt) {
      const startsAtTime = new Date(startsAt).getTime();
      if (!Number.isFinite(startsAtTime)) return fail(res, 400, 'Data de início inválida.');
      survey.startsAt = new Date(startsAtTime).toISOString();
    } else {
      survey.startsAt = null;
    }
  }

  if (
    survey.startsAt &&
    survey.endsAt &&
    new Date(survey.endsAt).getTime() <= new Date(survey.startsAt).getTime()
  ) {
    return fail(res, 400, 'A data de encerramento deve ser posterior à data de início.');
  }

  write('surveys', surveys);
  if (
    survey.status === 'draft' &&
    survey.startsAt &&
    new Date(survey.startsAt).getTime() <= Date.now()
  ) {
    const opened = openSurvey({
      surveyId: survey.id,
      accountId: req.account.id,
      baseUrl: `${req.protocol}://${req.get('host')}`,
    });
    if (opened && opened.ok) return res.json(surveySummary(opened.survey, req.account.id));
  }
  res.json(surveySummary(survey, req.account.id));
});

router.delete('/surveys/:id', protectedRoute, async (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem excluir pesquisas.');
  }
  const surveys = read('surveys');
  const survey = surveys.find(
    (item) => item.id === req.params.id && item.accountId === req.account.id
  );
  if (!survey) return fail(res, 404, 'Pesquisa não encontrada.');
  await require('../services/surveyDeletionService').deleteSurveyCycles(req.account.id, [survey.id]);
  res.status(204).end();
});

router.delete('/surveys', protectedRoute, async (req, res) => {
  if (req.account.role === 'viewer') return fail(res, 403, 'Sem permissão para excluir pesquisas.');
  const ids = req.body && req.body.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return fail(res, 400, 'Informe os IDs das pesquisas a excluir.');
  }
  const surveys = read('surveys');
  const toDelete = surveys.filter((s) => ids.includes(s.id) && s.accountId === req.account.id);
  if (toDelete.length === 0) return fail(res, 404, 'Nenhuma pesquisa encontrada para exclusão.');

  const deletedIds = toDelete.map((s) => s.id);
  await require('../services/surveyDeletionService').deleteSurveyCycles(req.account.id, deletedIds);
  res.json({ ok: true, deleted: deletedIds.length });
});

router.get('/surveys/preflight', protectedRoute, (req, res) => {
  const groupIds = (req.query.groupIds || '').split(',').map((s) => s.trim()).filter(Boolean);
  const accountGroups = scoped('groups', req.account.id);
  const closedSurveys = scoped('surveys', req.account.id).filter((s) => s.status === 'closed');
  res.json(
    preflightSurveyAudience({
      groupIds,
      accountGroups,
      closedSurveys,
      minResults: MIN_RESULTS,
    })
  );
});

router.post('/surveys/:id/dispatch-email', protectedRoute, async (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem disparar e-mails.');
  }
  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const data = getSurveyInvitationLinks({
    surveyId: req.params.id,
    accountId: req.account.id,
    baseUrl,
  });
  if (data.error) return fail(res, data.status, data.message);

  const pendingLinks = data.links.filter((l) => !l.used && l.link);
  if (pendingLinks.length === 0) {
    return fail(res, 400, 'Não há convites pendentes para envio.');
  }

  const { dispatchSurveyViaEmail } = require('../services/emailService');
  const result = await dispatchSurveyViaEmail(data.survey, pendingLinks);
  let userMessage;
  if (result.dispatched === 0 && result.skipped > 0 && result.errors === 0) {
    userMessage = `Nenhum e-mail enviado: ${result.skipped} colaboradores pendentes não possuem e-mail cadastrado. Use a planilha ou QR Code.`;
  } else if (result.dispatched === 0 && result.errors > 0) {
    userMessage = `Falha no envio de e-mails: ${result.error || 'Erro desconhecido'}.`;
  } else {
    userMessage = `Envio concluído: ${result.dispatched} convites enviados por e-mail, ${result.skipped} sem e-mail, ${result.errors} falhas.`;
  }
  res.json({ ok: result.dispatched > 0, message: userMessage, ...result });
});

router.post('/surveys/:id/open', protectedRoute, async (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem abrir pesquisas.');
  }
  const targetSurvey = read('surveys').find(
    (s) => s.id === req.params.id && s.accountId === req.account.id
  );
  if (!targetSurvey) return fail(res, 404, 'Pesquisa não encontrada.');

  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const result = openSurvey({
    surveyId: req.params.id,
    accountId: req.account.id,
    baseUrl,
    channel: 'web',
  });
  if (result.error) return fail(res, result.status, result.message);

  let dispatchResult = null;
  if (result.dispatchPromise) {
    try {
      dispatchResult = await result.dispatchPromise;
    } catch (err) {
      console.error('[OPEN-SURVEY-DISPATCH-ERR]', err.message);
    }
  }

  res.json({
    survey: surveySummary(result.survey, req.account.id),
    link: result.link,
    links: result.links,
    dispatchResult,
  });
});

router.post('/surveys/:id/reissue', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem reemitir links.');
  }
  const result = reissueLinks({
    surveyId: req.params.id,
    accountId: req.account.id,
    baseUrl: `${req.protocol}://${req.get('host')}`,
  });
  if (result.error) return fail(res, result.status, result.message);
  res.json(result);
});

router.get('/surveys/:id/distribution-links', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem acessar links de convite.');
  }
  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const data = getSurveyInvitationLinks({
    surveyId: req.params.id,
    accountId: req.account.id,
    baseUrl,
  });
  if (data.error) return fail(res, data.status, data.message);

  const pending = data.links.filter((l) => !l.used && l.link);
  res.json({
    sharedLink: data.sharedLink,
    totalInvited: data.links.length,
    pendingCount: pending.length,
    withEmailCount: pending.filter((l) => Boolean(l.email)).length,
    links: pending.map((l) => ({
      id: l.id,
      name: l.name,
      groupName: l.groupName,
      link: l.link,
    })),
  });
});

router.get('/surveys/:id/invitation-links/export', protectedRoute, async (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem exportar links de convite.');
  }
  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const data = getSurveyInvitationLinks({
    surveyId: req.params.id,
    accountId: req.account.id,
    baseUrl,
  });
  if (data.error) return fail(res, data.status, data.message);

  if (req.query.format === 'csv') {
    const lines = ['Colaborador;Setor;E-mail;Status;Link Individual'];
    for (const item of data.links) {
      const status = item.used ? 'Respondido' : 'Pendente';
      const link = item.used ? '(já respondido)' : item.link;
      lines.push(`"${item.name}";"${item.groupName}";"${item.email}";"${status}";"${link}"`);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="convites-${data.survey.id}.csv"`);
    return res.send('\uFEFF' + lines.join('\r\n'));
  }

  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Links da Pesquisa');
  ws.columns = [
    { header: 'Colaborador', key: 'name', width: 28 },
    { header: 'Setor / GHE', key: 'groupName', width: 22 },
    { header: 'E-mail', key: 'email', width: 30 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Link Individual', key: 'link', width: 58 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const item of data.links) {
    ws.addRow({
      name: item.name,
      groupName: item.groupName,
      email: item.email || '—',
      status: item.used ? 'Respondido' : 'Pendente',
      link: item.used ? '(já respondido)' : item.link,
    });
  }
  const buffer = await wb.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="convites-${data.survey.id}.xlsx"`);
  return res.send(Buffer.from(buffer));
});

router.get('/surveys/:id/participation', protectedRoute, (req, res) => {
  const result = getParticipation({ surveyId: req.params.id, accountId: req.account.id });
  if (result.error) return fail(res, result.status, result.message);
  const survey = scoped('surveys', req.account.id).find((row) => row.id === req.params.id);
  const summary = survey ? surveySummary(survey, req.account.id) : null;
  res.json({ ...result, canCloseEarly: Boolean(summary?.canCloseEarly), closeEarlyReason: summary?.closeEarlyReason || null });
});

router.post('/surveys/:id/extend', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem prorrogar prazos.');
  }
  const result = extendSurvey({
    surveyId: req.params.id,
    accountId: req.account.id,
    newEndsAt: req.body.newEndsAt || req.body.endsAt,
    reason: req.body.reason,
  });
  if (result.error) return fail(res, result.status, result.message);
  res.json(surveySummary(result.survey, req.account.id));
});

router.post('/surveys/:id/close', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem encerrar pesquisas.');
  }
  const survey = scoped('surveys', req.account.id).find((row) => row.id === req.params.id);
  if (!survey) return fail(res, 404, 'Pesquisa não encontrada.');
  const eligibility = surveySummary(survey, req.account.id);
  const result = closeSurvey({
    surveyId: req.params.id,
    accountId: req.account.id,
    earlyCloseEligible: eligibility.canCloseEarly,
    reason: req.body.reason,
  });
  if (result.error) return res.status(result.status || 409).json(result);

  const responses = scoped('responses', req.account.id).filter(
    (r) => r.surveyId === result.survey.id
  );
  const surveys = read('surveys');
  const targetSurvey = surveys.find((s) => s.id === result.survey.id);
  if (targetSurvey) {
    targetSurvey.result = publishableAggregate(targetSurvey, responses);
    write('surveys', surveys);
  }
  const reports = ensureReports(req.account.id);
  require('../services/notificationService').dispatchQueuedNotifications().catch(() => {});
  const report = reports.find((r) => r.surveyId === result.survey.id);
  const summary = surveySummary(targetSurvey || result.survey, req.account.id);
  res.json({ ...summary, reportId: report?.id });
});

router.post('/surveys/:id/dev/advance-cycle', protectedRoute, (req, res) => {
  if (process.env.NODE_ENV !== 'development') {
    return fail(res, 404, 'A simulação de ciclos só está disponível em desenvolvimento.');
  }
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas gestores podem avançar ciclos.');
  }

  let surveys = read('surveys');
  let source = surveys.find((row) => row.id === req.params.id && row.accountId === req.account.id);
  if (!source) return fail(res, 404, 'Pesquisa não encontrada.');
  if (source.devNextSurveyId) {
    const existingNext = surveys.find((row) => row.id === source.devNextSurveyId && row.accountId === req.account.id);
    if (existingNext) return res.json({ closed: surveySummary(source, req.account.id), next: surveySummary(existingNext, req.account.id) });
  }

  if (source.status === 'open') {
    const closed = closeSurvey({
      surveyId: source.id,
      accountId: req.account.id,
      allowDevelopmentEarlyClose: true,
      reason: 'Avanço de ciclo em ambiente de desenvolvimento',
    });
    if (closed.error) return res.status(closed.status || 409).json(closed);
  } else if (source.status !== 'closed') {
    return fail(res, 409, 'Abra e conclua a coleta antes de avançar para o próximo ciclo.');
  }

  surveys = read('surveys');
  source = surveys.find((row) => row.id === req.params.id && row.accountId === req.account.id);
  if (!source) return fail(res, 404, 'Pesquisa não encontrada.');
  const responses = scoped('responses', req.account.id).filter((row) => row.surveyId === source.id);
  source.responseCount = source.responseCount ?? responses.length;
  source.result = publishableAggregate(source, responses);
  write('surveys', surveys);
  const reports = ensureReports(req.account.id);
  const report = reports.find((row) => row.surveyId === source.id);

  const nextIndex = (Number(source.devCycleIndex) || 1) + 1;
  const seriesId = source.devCycleSeriesId || source.id;
  const startsAt = new Date(Date.now() + 60_000);
  const next = {
    id: id(),
    accountId: req.account.id,
    title: source.title,
    cycle: `Ciclo ${nextIndex}`,
    model: source.model,
    instrument: JSON.parse(JSON.stringify(surveyInstrument(source))),
    collectionChannel: 'web',
    groupIds: source.groupIds || (source.groupId ? [source.groupId] : []),
    groupId: source.groupId,
    memberIds: [...(source.memberIds || [])],
    companyContext: source.companyContext ? JSON.parse(JSON.stringify(source.companyContext)) : null,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 15 * 86400000).toISOString(),
    status: 'draft',
    createdAt: new Date().toISOString(),
    participationTarget: source.participationTarget || 0.7,
    devCycleSimulation: true,
    devCycleSeriesId: seriesId,
    devCycleIndex: nextIndex,
    devParentSurveyId: source.id,
  };
  source.devCycleSeriesId = seriesId;
  source.devCycleIndex = Number(source.devCycleIndex) || 1;
  source.devNextSurveyId = next.id;
  surveys.push(next);
  write('surveys', surveys);
  require('../services/notificationService').dispatchQueuedNotifications().catch(() => {});
  res.status(201).json({
    closed: surveySummary(source, req.account.id),
    reportId: report?.id || null,
    next: surveySummary(next, req.account.id),
    nextStartsAt: next.startsAt,
  });
});

module.exports = router;
