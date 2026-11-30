const express = require('express');
const { read, write } = require('../config/equilibraStorage');
const { surveyInstrument } = require('../domain/instruments');
const { buildCycleReport } = require('../domain/reporting');
const exportService = require('../services/reportExportService');
const managementRepo = require('../repositories/managementRepository');
const todayService = require('../services/todayService');
const { MIN_RESULTS, fail, scoped, protectedRoute } = require('./shared/authContext');
const { surveySummary, ensureReports, closeExpired } = require('./shared/surveyHelpers');

const router = express.Router();

router.get('/reports', protectedRoute, (req, res) => {
  closeExpired(req.account.id, req);
  res.json(ensureReports(req.account.id));
});

router.get('/reports/history/export', protectedRoute, async (req, res) => {
  ensureReports(req.account.id);
  const reports = scoped('reports', req.account.id);
  const buffer = await exportService.generateHistoryXlsx(reports, req.account);
  const dateStr = new Date().toISOString().slice(0, 10);
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="equilibra-historico-ciclos-${dateStr}.xlsx"`,
    'Content-Length': String(buffer.length),
  });
  return res.send(Buffer.from(buffer));
});

router.get('/reports/:id', protectedRoute, (req, res) => {
  ensureReports(req.account.id);
  const report = scoped('reports', req.account.id).find(
    (r) => r.id === req.params.id || r.surveyId === req.params.id
  );
  if (!report) return fail(res, 404, 'Relatório não encontrado.');
  res.json(report);
});

router.get('/reports/:id/export', protectedRoute, async (req, res) => {
  ensureReports(req.account.id);
  const report = scoped('reports', req.account.id).find(
    (r) => r.id === req.params.id || r.surveyId === req.params.id
  );
  if (!report) return fail(res, 404, 'Relatório não encontrado.');

  const format = (req.query.format || 'json').toLowerCase();
  exportService.logExportAudit(req.account, report, format);

  if (format === 'csv') {
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportService.getExportFileName(report, 'csv')}"`,
    });
    return res.send(exportService.generateCsv(report));
  }
  if (format === 'xlsx') {
    const buffer = await exportService.generateXlsx(report);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${exportService.getExportFileName(report, 'xlsx')}"`,
      'Content-Length': String(buffer.length),
    });
    return res.send(Buffer.from(buffer));
  }
  if (format === 'pdf') {
    const buffer = await exportService.generatePdf(report, req.account);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${exportService.getExportFileName(report, 'pdf')}"`,
      'Content-Length': String(buffer.length),
    });
    return res.send(buffer);
  }
  if (format === 'json') {
    res.set({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportService.getExportFileName(report, 'json')}"`,
    });
    return res.json(exportService.generateJson(report));
  }
  return fail(res, 400, 'Formato de exportação inválido. Utilize pdf, xlsx, csv ou json.');
});

router.post('/reports/:id/accept', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem registrar o aceite do relatório.');
  }
  const reports = read('reports');
  const report = reports.find(
    (r) =>
      (r.id === req.params.id || r.surveyId === req.params.id) && r.accountId === req.account.id
  );
  if (!report) return fail(res, 404, 'Relatório não encontrado.');

  const acceptance = {
    userId: req.account.userId || req.account.id,
    userName: req.body?.acceptedBy || req.account.name || 'Responsável RH/SST',
    acceptedBy: req.body?.acceptedBy || req.account.name || 'Responsável RH/SST',
    notes: req.body?.notes || '',
    acceptedAt: new Date().toISOString(),
    instrumentVersion: report.instrument?.version || 1,
    reportVersion: report.schemaVersion || 2,
    statement:
      'Reconheço que o PGR e as medidas são de responsabilidade da empresa e que o Equilibra é uma ferramenta de apoio.',
  };

  report.acceptance = acceptance;
  report.formalAcceptance = acceptance;
  write('reports', reports);

  try {
    managementRepo.transaction(req.account, 'report.accepted', () => ({
      id: report.id,
      surveyId: report.surveyId,
      acceptance,
    }));
  } catch (err) {
    console.error('Erro na auditoria de aceite:', err.message);
  }
  res.json({ ok: true, report, acceptance, formalAcceptance: acceptance });
});

router.post('/reports/:id/reevaluate', protectedRoute, (req, res) => {
  if (req.account.role === 'viewer') {
    return fail(res, 403, 'Apenas administradores podem reavaliar relatórios.');
  }
  const reports = read('reports');
  const report = reports.find(
    (r) =>
      (r.id === req.params.id || r.surveyId === req.params.id) && r.accountId === req.account.id
  );
  if (!report) return fail(res, 404, 'Relatório não encontrado.');

  const hasGenFailed = report.publication?.reasons?.some((r) => r.code === 'generation_failed');
  if (!hasGenFailed && report.publication?.status !== 'pending') {
    return fail(
      res,
      400,
      'Apenas relatórios com falha técnica de processamento podem ser reavaliados. Relatórios protegidos por regras de privacidade e sigilo não podem ser alterados.'
    );
  }

  const surveys = scoped('surveys', req.account.id);
  const survey = surveys.find((s) => s.id === report.surveyId);
  if (!survey) return fail(res, 404, 'Pesquisa do relatório não encontrada.');

  const newReport = buildCycleReport({
    survey,
    instrument: surveyInstrument(survey),
    responses: scoped('responses', req.account.id).filter((item) => item.surveyId === survey.id),
    previousReports: reports.filter(
      (item) => item.accountId === req.account.id && item.surveyId !== survey.id
    ),
    previousSurveys: surveys.filter((item) => item.id !== survey.id),
    minResults: MIN_RESULTS,
  });

  const idx = reports.findIndex((r) => r.id === report.id);
  reports[idx] = newReport;
  write('reports', reports);
  res.json(newReport);
});

router.get('/dashboard', protectedRoute, (req, res) => {
  closeExpired(req.account.id, req);
  const surveys = scoped('surveys', req.account.id).map((item) =>
    surveySummary(item, req.account.id)
  );
  const published = surveys
    .filter((item) => item.result)
    .sort((a, b) => new Date(b.closedAt) - new Date(a.closedAt));
  const responses = scoped('responses', req.account.id).filter((item) =>
    published.some((survey) => survey.id === item.surveyId)
  );
  const groups = scoped('groups', req.account.id);
  res.json({
    members: scoped('members', req.account.id).length,
    groups: groups.length,
    customGroups: groups.filter((item) => !item.isDefault).length,
    surveys: surveys.length,
    open: surveys.filter((item) => item.status === 'open').length,
    closed: surveys.filter((item) => item.status === 'closed').length,
    published: published.length,
    responseCount: responses.length,
    result: published[0]?.result || null,
    latestCycle: published[0]?.cycle || null,
    recent: published.slice(0, 3).map((item) => ({
      id: item.id,
      title: item.title,
      cycle: item.cycle,
      groupName: item.groupName,
      responseCount: item.responseCount,
    })),
  });
});

router.get('/today', protectedRoute, (req, res) => {
  closeExpired(req.account.id, req);
  ensureReports(req.account.id);

  const surveys = scoped('surveys', req.account.id).map((item) =>
    surveySummary(item, req.account.id)
  );
  let assessments = [];
  let actions = [];
  try {
    const mgmt = managementRepo.get(req.account.id);
    assessments = mgmt.assessments || [];
    actions = mgmt.actions || [];
  } catch (err) {
    console.error('Erro ao ler workspace de gestão para /today:', err.message);
  }

  res.json(
    todayService.computeDecisionQueue(req.account, {
      surveys,
      reports: scoped('reports', req.account.id),
      assessments,
      actions,
      members: scoped('members', req.account.id),
      groups: scoped('groups', req.account.id),
    })
  );
});

module.exports = router;
