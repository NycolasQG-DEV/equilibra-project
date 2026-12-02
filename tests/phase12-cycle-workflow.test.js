const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.EQUILIBRA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'equilibra-cycle-'));
process.env.GROQ_API_KEY = '';

const app = require('../src/server');
const storage = require('../src/config/equilibraStorage');
const repo = require('../src/repositories/managementRepository');
const { processPublishedReports, recordMeasurementAttempts, enqueueDueReminders } = require('../src/services/actionAutomationService');
const { dispatchQueuedNotifications } = require('../src/services/notificationService');

async function seedClosedSurvey(call, cookie, groupId, model, scoreValue, title) {
  const created = await call('/surveys', 'POST', {
    title,
    cycle: title,
    model,
    groupIds: [groupId],
    endsAt: new Date(Date.now() + 86400000).toISOString(),
  }, cookie);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const opened = await call(`/surveys/${created.body.id}/open`, 'POST', {}, cookie);
  assert.equal(opened.status, 200);
  const meta = await call('/meta', 'GET', undefined, cookie);
  const template = meta.body.templates.find((t) => t.name === model);
  const answers = Object.fromEntries(template.factors.map(([k]) => [k, scoreValue]));
  for (const link of opened.body.links) {
    const resp = await call(`/respond/${link.token}`, 'POST', { answers }, '');
    assert.equal(resp.status, 201);
  }
  const closed = await call(`/surveys/${created.body.id}/close`, 'POST', { confirmEarlyClose: true }, cookie);
  assert.equal(closed.status, 200);
  const reports = await call('/reports', 'GET', undefined, cookie);
  return reports.body.find((r) => r.surveyId === created.body.id);
}

test('Fluxo completo integrado: ciclo, equipe, e-mail, execução, comparação, incompatível, sem melhora, piora e desativação', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function call(route, method = 'GET', body, session = '') {
    const res = await fetch(`${base}${route}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Cookie: session } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
      cookie: res.headers.get('set-cookie')?.split(';')[0] || '',
    };
  }

  try {
    // 1. Cadastro da conta principal (Administrador) + equipe e grupo
    const admin = await call('/auth/register', 'POST', {
      name: 'Clara Gestora',
      company: 'Indústria Alfa',
      email: 'clara@alfa.test',
      password: 'senha-segura-123',
    });
    assert.equal(admin.status, 201);

    const memberIds = [];
    for (let i = 1; i <= 5; i++) {
      const m = await call('/members', 'POST', { name: `Colab ${i}`, email: `c${i}@alfa.test` }, admin.cookie);
      assert.equal(m.status, 201);
      memberIds.push(m.body.id);
    }
    const groupA = await call('/groups', 'POST', { name: 'Operações', memberIds }, admin.cookie);
    assert.equal(groupA.status, 201);

    // 2. Convida responsável (com cargo != permissão) e usuário Consulta (viewer)
    // Simula ausência de provedor de e-mail para garantir que convite e atribuição não falham
    const invResp = await call('/management/team/invitations', 'POST', {
      email: 'responsavel@alfa.example',
      role: 'action_responsible',
      jobTitle: 'Gerente de Operações',
    }, admin.cookie);
    assert.equal(invResp.status, 201);
    assert.equal(invResp.body.emailSent, false);
    assert.ok(invResp.body.token, 'Deve retornar fallback de token quando e-mail falha');

    const respUser = await call('/auth/register', 'POST', {
      name: 'Lucas Operações',
      company: 'Ignorada',
      email: 'responsavel@alfa.example',
      password: 'senha-segura-123',
      invitationToken: invResp.body.token,
    });
    assert.equal(respUser.status, 201);
    assert.equal(respUser.body.role, 'action_responsible');
    assert.equal(respUser.body.jobTitle, 'Gerente de Operações');

    const invViewer = await call('/management/team/invitations', 'POST', {
      email: 'consulta@alfa.test',
      role: 'viewer',
      jobTitle: 'Diretoria',
    }, admin.cookie);
    assert.equal(invViewer.status, 201);
    const viewerUser = await call('/auth/register', 'POST', {
      name: 'Marta Consulta',
      company: 'Ignorada',
      email: 'consulta@alfa.test',
      password: 'senha-segura-123',
      invitationToken: invViewer.body.token,
    });
    assert.equal(viewerUser.status, 201);

    // 3. Publica ciclo 1 (HSE) e avalia achado
    const hseName = 'HSE — indicador de estresse (português publicado)';
    const baseline = await seedClosedSurvey(call, admin.cookie, groupA.data?.id || groupA.body.id, hseName, 2, 'Ciclo 1 Base');
    assert.equal(baseline.published, true);

    const createdAssessment = await call('/management/assessments', 'POST', {
      reportId: baseline.id,
      factor: 'demandas',
      title: 'Sobrecarga no setor Operações',
      severity: 4,
      probability: 4,
      context: 'Escalas concentradas no fim de semana.',
      status: 'investigating',
    }, admin.cookie);
    assert.equal(createdAssessment.status, 201);

    const evaluatedAssessment = await call(`/management/assessments/${createdAssessment.body.id}`, 'PUT', {
      ...createdAssessment.body,
      decision: 'Reorganizar escala e instituir pausas.',
      status: 'evaluated',
    }, admin.cookie);
    assert.equal(evaluatedAssessment.status, 200);

    // 4. Cria medida vinculada atribuída ao responsável (sem anexo obrigatório)
    const todayStr = require('../src/domain/dates').today();
    const todayMs = Date.parse(`${todayStr}T12:00:00Z`);
    const dueStr = new Date(todayMs + 86400000).toISOString().slice(0, 10);
    const revStr = new Date(todayMs + 2 * 86400000).toISOString().slice(0, 10);

    const action1Res = await call('/management/actions', 'POST', {
      assessmentId: evaluatedAssessment.body.id,
      title: 'Redistribuir demandas do turno',
      description: 'Equilibrar entregas semanais.',
      instructions: 'Revisar escala com líderes até sexta.',
      ownerUserId: respUser.body.userId,
      dueDate: dueStr,
      reviewDate: revStr,
      successCriteria: 'Melhora >= 0,3 no fator Demandas',
      priority: 'high',
    }, admin.cookie);
    assert.equal(action1Res.status, 201);
    assert.equal(action1Res.body.owner, 'Lucas Operações');

    // Medida com revisão técnica obrigatória (não fecha automaticamente)
    const actionTechRes = await call('/management/actions', 'POST', {
      assessmentId: evaluatedAssessment.body.id,
      title: 'Revisão qualitativa de processos',
      ownerUserId: respUser.body.userId,
      dueDate: dueStr,
      reviewDate: revStr,
      successCriteria: 'Avaliação qualitativa do SESMT',
      evaluationMode: 'technical_review',
    }, admin.cookie);
    assert.equal(actionTechRes.status, 201);

    // 5. Escopo de acesso: responsável vê suas medidas, não acessa /surveys nem /reports; viewer não edita
    assert.equal((await call('/surveys', 'GET', undefined, respUser.cookie)).status, 403);
    assert.equal((await call('/management/assessments', 'POST', {}, viewerUser.cookie)).status, 403);
    const respWs = await call('/management/workspace', 'GET', undefined, respUser.cookie);
    assert.equal(respWs.status, 200);
    assert.equal(respWs.body.actions.length, 2);

    // 6. Configura lembretes enquanto medidas estão abertas e garante idempotência
    const remCfg = await call('/management/reminders/settings', 'PUT', {
      enabled: true,
      daysBeforeDue: 1,
      overdueIntervalDays: 7,
      observationOnly: false,
    }, admin.cookie);
    assert.equal(remCfg.status, 200);

    const adminId = admin.body.id;
    enqueueDueReminders(adminId, todayStr);
    enqueueDueReminders(adminId, todayStr); // segunda chamada no mesmo dia não duplica
    const wsBeforeSend = repo.get(adminId);
    const reminderJobs = wsBeforeSend.notifications.filter((n) => n.type === 'action_reminder');
    assert.equal(reminderJobs.length, 2); // 1 por medida em aberto com prazo em +1 dia
    await dispatchQueuedNotifications();

    // 7. Responsável inicia e registra execução sem arquivo anexo obrigatório
    const started1 = await call(`/management/actions/${action1Res.body.id}/start`, 'POST', { version: action1Res.body.version }, respUser.cookie);
    assert.equal(started1.status, 200);
    const impl1 = await call(`/management/actions/${action1Res.body.id}/implementation`, 'POST', {
      completedAt: todayStr,
      description: 'Escala redistribuída com líderes.',
      version: started1.body.version,
    }, respUser.cookie);
    assert.equal(impl1.status, 200);
    assert.equal(impl1.body.status, 'implemented');

    const startedTech = await call(`/management/actions/${actionTechRes.body.id}/start`, 'POST', { version: actionTechRes.body.version }, respUser.cookie);
    const implTech = await call(`/management/actions/${actionTechRes.body.id}/implementation`, 'POST', {
      completedAt: todayStr,
      description: 'Oficina realizada com equipe.',
      version: startedTech.body.version,
    }, respUser.cookie);
    assert.equal(implTech.status, 200);

    // Medidas já implantadas não devem receber novos lembretes de vencimento de execução
    enqueueDueReminders(adminId, dueStr);
    assert.equal(repo.get(adminId).notifications.filter((n) => n.type === 'action_reminder').length, 2);

    // 8. Publica ciclo incompatível (público diferente): NÃO deve concluir medida nem marcar falha
    const otherMemberIds = [];
    for (let i = 1; i <= 5; i++) {
      const em = await call('/members', 'POST', { name: `Outro ${i}`, email: `outro${i}@alfa.test` }, admin.cookie);
      assert.equal(em.status, 201);
      otherMemberIds.push(em.body.id);
    }
    const groupB = await call('/groups', 'POST', { name: 'Outro Setor', memberIds: otherMemberIds }, admin.cookie);
    const incompatReport = await seedClosedSurvey(call, admin.cookie, groupB.body.id, hseName, 4, 'Ciclo Incompatível');
    assert.equal(incompatReport.published, true);
    const wsAfterIncompat = repo.get(adminId);
    const a1Incompat = wsAfterIncompat.actions.find((a) => a.id === action1Res.body.id);
    assert.equal(a1Incompat.status, 'implemented');
    assert.ok(a1Incompat.latestMeasurementNote, 'Deve registrar motivo da não comparabilidade');

    // 9. Publica ciclo compatível com melhora (nota 4 vs 2 -> delta positivo para itens não-invertidos / ou ajusta baseline para testar melhora/sem mudança/piora)
    // Nota: em HSE demandas são invertidas (score 2 -> média 4; score 4 -> média 2). Então score 1 no novo ciclo => média 5 (melhora +1)!
    const improvedReport = await seedClosedSurvey(call, admin.cookie, groupA.body.id, hseName, 1, 'Ciclo 2 Melhora');
    const wsAfterGood = repo.get(adminId);
    const a1Good = wsAfterGood.actions.find((a) => a.id === action1Res.body.id);
    const aTechGood = wsAfterGood.actions.find((a) => a.id === actionTechRes.body.id);
    assert.equal(a1Good.status, 'effective', 'Medida mensurável deve concluir automaticamente');
    assert.equal(a1Good.reviewOutcome.causalClaim, false);
    assert.ok(a1Good.reviewOutcome.ruleApplied);
    assert.ok(a1Good.reviewOutcome.instrumentId);
    assert.ok(a1Good.reviewOutcome.instrumentVersion !== undefined);
    assert.equal(a1Good.reviewOutcome.baselineResponseCount, 5);
    assert.equal(a1Good.reviewOutcome.measurementResponseCount, 5);
    assert.equal(aTechGood.status, 'implemented', 'Medida de revisão técnica não deve fechar automaticamente');
    assert.equal(aTechGood.reviewOutcome.needsTechnicalReview, true);

    // 9a. Exige responsável da equipe quando requireTeamAssignee está ativo
    const missingTeamAssignee = await call('/management/actions', 'POST', {
      assessmentId: evaluatedAssessment.body.id,
      title: 'Sem conta vinculada',
      owner: 'Nome Digitado',
      requireTeamAssignee: true,
      dueDate: dueStr,
      reviewDate: revStr,
      successCriteria: 'Melhora >= 0,3',
    }, admin.cookie);
    assert.equal(missingTeamAssignee.status, 400);

    // 9b. Modo de observação: calcula e registra desfecho sem alterar status
    const obsMeasure = await call('/management/actions', 'POST', {
      assessmentId: evaluatedAssessment.body.id,
      title: 'Medida em observação',
      ownerUserId: respUser.body.userId,
      dueDate: dueStr,
      reviewDate: revStr,
      successCriteria: 'Melhora >= 0,3',
    }, admin.cookie);
    const obsStart = await call(`/management/actions/${obsMeasure.body.id}/start`, 'POST', { version: obsMeasure.body.version }, respUser.cookie);
    const obsImpl = await call(`/management/actions/${obsMeasure.body.id}/implementation`, 'POST', {
      completedAt: todayStr,
      description: 'Executada em modo observação',
      version: obsStart.body.version,
    }, respUser.cookie);
    assert.equal(obsImpl.status, 200);

    await call('/management/reminders/settings', 'PUT', { observationOnly: true }, admin.cookie);
    const obsGoodReport = {
      ...baseline,
      id: 'rep-obs-good',
      surveyId: 'srv-obs-good',
      closedAt: new Date(Date.now() + 30000).toISOString(),
      result: baseline.result.map((f) => (f.key === 'demandas' ? { ...f, average: f.average + 1 } : f)),
    };
    processPublishedReports(adminId, [baseline, obsGoodReport]);
    const actObs = repo.get(adminId).actions.find((a) => a.id === obsMeasure.body.id);
    assert.equal(actObs.status, 'implemented', 'Modo observação não deve alterar status automaticamente');
    assert.equal(actObs.reviewOutcome.observationOnly, true);
    assert.equal(actObs.reviewOutcome.outcome, 'improved');
    await call('/management/reminders/settings', 'PUT', { observationOnly: false }, admin.cookie);

    // 10. Testa sem mudança suficiente e piora usando actionAutomationService direto em cenários sintéticos
    const neutralMeasure = await call('/management/actions', 'POST', {
      assessmentId: evaluatedAssessment.body.id,
      title: 'Medida estável',
      ownerUserId: respUser.body.userId,
      dueDate: dueStr,
      reviewDate: revStr,
      successCriteria: 'Melhora >= 0,3',
    }, admin.cookie);
    const ns = await call(`/management/actions/${neutralMeasure.body.id}/start`, 'POST', { version: neutralMeasure.body.version }, respUser.cookie);
    const ni = await call(`/management/actions/${neutralMeasure.body.id}/implementation`, 'POST', {
      completedAt: todayStr,
      description: 'Executada',
      version: ns.body.version,
    }, respUser.cookie);
    assert.equal(ni.status, 200);

    // Força timestamp passado na implantação para testar ciclo neutro e ciclo de piora
    const sameReport = {
      ...baseline,
      id: 'rep-neutral',
      surveyId: 'srv-neutral',
      closedAt: new Date(Date.now() + 60000).toISOString(),
    };
    processPublishedReports(adminId, [baseline, sameReport]);
    const wsNeutral = repo.get(adminId);
    const actNeutral = wsNeutral.actions.find((a) => a.id === neutralMeasure.body.id);
    assert.equal(actNeutral.status, 'implemented');
    assert.equal(actNeutral.reviewOutcome.outcome, 'neutral');
    assert.equal(actNeutral.reviewOutcome.replanSuggested, true);

    const worseReport = {
      ...baseline,
      id: 'rep-worse',
      surveyId: 'srv-worse',
      closedAt: new Date(Date.now() + 120000).toISOString(),
      result: baseline.result.map((f) => (f.key === 'demandas' ? { ...f, average: f.average - 1 } : f)),
    };
    processPublishedReports(adminId, [baseline, worseReport]);
    const wsWorse = repo.get(adminId);
    const actWorse = wsWorse.actions.find((a) => a.id === neutralMeasure.body.id);
    assert.equal(actWorse.status, 'ineffective');
    assert.equal(actWorse.reviewOutcome.alertNeeded, true);
    const alertJobs = wsWorse.notifications.filter((n) => n.type === 'action_worsened');
    assert.ok(alertJobs.length >= 1, 'Piora deve gerar alerta para equipe gestora');
    assert.equal(alertJobs.some((n) => n.userId === viewerUser.body.userId), false, 'Viewer não deve receber alerta operacional');

    // 10b. Risco controlado exige medida eficaz com evidência/resultado compatível e nenhuma pendência aberta
    const riskTwo = await call('/management/assessments', 'POST', {
      reportId: improvedReport.id,
      factor: 'demandas',
      title: 'Acompanhamento de demandas pós-ajuste',
      severity: 2,
      probability: 2,
      context: 'Ajuste em andamento.',
      decision: 'Monitorar e confirmar redução.',
      status: 'evaluated',
    }, admin.cookie);
    assert.equal(riskTwo.status, 201);
    const prematureControl = await call(`/management/assessments/${riskTwo.body.id}`, 'PUT', {
      ...riskTwo.body,
      status: 'controlled',
    }, admin.cookie);
    assert.equal(prematureControl.status, 409, 'Não deve controlar risco sem medida eficaz concluída');

    const ctrlAction = await call('/management/actions', 'POST', {
      assessmentId: riskTwo.body.id,
      title: 'Consolidar escala revisada',
      ownerUserId: respUser.body.userId,
      dueDate: todayStr,
      reviewDate: todayStr,
      successCriteria: 'Manter melhoria registrada',
    }, admin.cookie);
    const cs = await call(`/management/actions/${ctrlAction.body.id}/start`, 'POST', { version: ctrlAction.body.version }, respUser.cookie);
    const ci = await call(`/management/actions/${ctrlAction.body.id}/implementation`, 'POST', {
      completedAt: todayStr,
      description: 'Escala consolidada.',
      version: cs.body.version,
    }, respUser.cookie);
    const ce = await call(`/management/actions/${ctrlAction.body.id}`, 'PUT', {
      ...ci.body,
      status: 'effective',
      review: 'Indicador estável e validado em revisão.',
      version: ci.body.version,
    }, admin.cookie);
    assert.equal(ce.status, 200);
    const controlledRisk = await call(`/management/assessments/${riskTwo.body.id}`, 'PUT', {
      ...riskTwo.body,
      status: 'controlled',
    }, admin.cookie);
    assert.equal(controlledRisk.status, 200);
    assert.equal(controlledRisk.body.status, 'controlled');

    // 10c. Falha real do provedor de e-mail não desfaz medida e registra tentativa/erro + reenvio manual
    const emailService = require('../src/services/emailService');
    const originalSendNotice = emailService.sendActionNoticeEmail;
    try {
      emailService.sendActionNoticeEmail = async () => ({ ok: false, error: 'Provedor SMTP indisponível' });
      const failAction = await call('/management/actions', 'POST', {
        assessmentId: evaluatedAssessment.body.id,
        title: 'Medida com e-mail indisponível',
        ownerUserId: respUser.body.userId,
        dueDate: dueStr,
        reviewDate: revStr,
        successCriteria: 'Confirmar recebimento na plataforma',
      }, admin.cookie);
      assert.equal(failAction.status, 201);
      await new Promise((r) => setTimeout(r, 50));
      await dispatchQueuedNotifications();
      const wsFail = repo.get(adminId);
      const failedJob = wsFail.notifications.find((n) => n.actionId === failAction.body.id && n.type === 'action_assigned');
      assert.ok(failedJob);
      assert.equal(failedJob.attempts >= 1, true);
      assert.match(failedJob.lastError || '', /SMTP indisponível/);

      emailService.sendActionNoticeEmail = originalSendNotice;
      const retried = await call(`/management/notifications/${failedJob.id}/retry`, 'POST', {}, admin.cookie);
      assert.equal(retried.status, 200);
      assert.equal(retried.body.status, 'sent');
    } finally {
      emailService.sendActionNoticeEmail = originalSendNotice;
    }

    // 10d. Snapshot de cópia de segurança antes de alterações/migrações
    const { createBackup } = require('../scripts/backup-data');
    const backupDir = path.join(process.env.EQUILIBRA_DATA_DIR, 'backups');
    const backupResult = createBackup(backupDir);
    assert.ok(fs.existsSync(path.join(backupResult.targetDir, 'manifest.json')));
    assert.ok(backupResult.manifest.collections.management >= 1);

    // 11. Desativar/remover responsável preserva nome e histórico nas medidas
    const delResp = await call(`/management/team/${respUser.body.userId}`, 'DELETE', undefined, admin.cookie);
    assert.equal(delResp.status, 204);
    const wsAfterDelete = await call('/management/workspace', 'GET', undefined, admin.cookie);
    const preserved = wsAfterDelete.body.actions.find((a) => a.id === action1Res.body.id);
    assert.equal(preserved.owner, 'Lucas Operações');
    assert.equal(preserved.ownerActive, false);
    assert.equal(preserved.ownerRemoved, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(process.env.EQUILIBRA_DATA_DIR, { recursive: true, force: true });
  }
});
