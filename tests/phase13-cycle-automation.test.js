const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'equilibra-phase13-'));
process.env.EQUILIBRA_DATA_DIR = directory;

const { setupTestCompany } = require('./helpers/syntheticCompany');
const seed = setupTestCompany(directory);
const app = require('../src/server');
const storage = require('../src/config/equilibraStorage');
const scheduler = require('../src/services/scheduler');

test('ciclo fecha ao completar respostas e prazo gera relatório comparável no agendador', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const survey = seed.surveys.find((row) => row.id === 'srv-synth-c2-open');
  const currentSurveys = storage.read('surveys');
  currentSurveys.find((row) => row.id === survey.id).endsAt = new Date(Date.now() + 86400_000).toISOString();
  storage.write('surveys', currentSurveys);
  const answers = {
    demandas: 4,
    autonomia: 4,
    apoio: 4,
    relacoes: 4,
    reconhecimento: 4,
    jornada: 4,
    mudancas: 4,
    seguranca: 4,
  };

  try {
    const { reissueLinks } = require('../src/services/surveyLifecycle');
    const pendingLinks = reissueLinks({ surveyId: survey.id, accountId: survey.accountId }).links;
    for (const link of pendingLinks) {
      const response = await fetch(`${base}/respond/${link.token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      assert.equal(response.status, 201, await response.text());
    }

    const completed = storage.read('surveys').find((row) => row.id === survey.id);
    assert.equal(completed.status, 'closed');
    assert.equal(completed.responseCount, completed.memberIds.length);
    assert.equal(completed.closedReason, 'all_responses_received');
    assert.ok(Array.isArray(completed.result), 'resultado agregado precisa ficar no snapshot do ciclo para aplicar proteção de sobreposição');

    const completedReport = storage.read('reports').find((row) => row.surveyId === survey.id);
    assert.ok(completedReport?.published, 'fechamento por conclusão deve materializar relatório publicado');
    assert.equal(completedReport.comparison.comparable, true, 'deve comparar com ciclo anterior do mesmo público e instrumento');

    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: seed.account.email, password: 'senha-teste-123' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    const inbox = await fetch(`${base}/management/inbox`, { headers: { Cookie: cookie } });
    assert.equal(inbox.status, 200);
    assert.ok((await inbox.json()).counts.resultados >= 2, 'aviso de resultado deve aparecer sem abrir a tela de resultados');

    const expiringSurvey = {
      ...survey,
      id: 'srv-synth-c3-expired',
      title: 'Pulso após prazo',
      cycle: 'Ciclo 3',
      memberIds: [...survey.memberIds.slice(5), 'mbr-new-001', 'mbr-new-002', 'mbr-new-003', 'mbr-new-004', 'mbr-new-005'],
      audienceFingerprint: 'changed-member-roster',
      status: 'open',
      endsAt: new Date(Date.now() - 60_000).toISOString(),
      closedAt: undefined,
      responseCount: undefined,
      closedReason: undefined,
    };
    const surveys = storage.read('surveys');
    surveys.push(expiringSurvey);
    storage.write('surveys', surveys);
    const responses = storage.read('responses');
    for (const [index] of expiringSurvey.memberIds.slice(0, 5).entries()) {
      responses.push({
        id: `rsp-expired-${index}`,
        accountId: expiringSurvey.accountId,
        surveyId: expiringSurvey.id,
        segmentId: expiringSurvey.segments[0].id,
        submittedDay: new Date().toISOString().slice(0, 10),
        answers,
      });
    }
    storage.write('responses', responses);

    await scheduler.tick();
    const expired = storage.read('surveys').find((row) => row.id === expiringSurvey.id);
    const expiredReport = storage.read('reports').find((row) => row.surveyId === expiringSurvey.id);
    assert.equal(expired.status, 'closed');
    assert.ok(expiredReport, 'fechamento por prazo deve gerar relatório no mesmo ciclo do agendador');
    assert.equal(expiredReport.comparison.comparable, true);
    assert.equal(expiredReport.comparison.comparisonBasis, 'same_group_scope', 'mudança de pessoas não deve bloquear comparação do mesmo escopo de grupos');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
