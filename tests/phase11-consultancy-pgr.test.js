'use strict';

const assert = require('node:assert/strict');
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'equilibra-phase11-'));
process.env.EQUILIBRA_DATA_DIR = directory;
process.env.BILLING_ENFORCE = 'false';
process.env.GROQ_API_KEY = '';

const app = require('../src/server');
const { instrumentForModel } = require('../src/domain/instruments');
const { validateAssessment } = require('../src/domain/workflow');

async function call(base, route, method = 'GET', body, session, extraHeaders = {}) {
  const response = await fetch(base + route, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Cookie: session } : {}),
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: response.status,
    body: response.status === 204 ? null : await response.json().catch(() => null),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}

describe('FASE 11 — Consultoria Multi-Empresa, GHE, COPSOQ-BR e Matriz PGR', () => {
  let server, base, session;

  before(async () => {
    server = app.listen(0);
    await new Promise((res) => server.once('listening', res));
    base = `http://127.0.0.1:${server.address().port}/api`;
    const reg = await call(base, '/auth/register', 'POST', {
      name: 'Engenheiro SST',
      email: `sst-${Date.now()}@consultoria.test`,
      password: 'Senha@Forte123!SST',
      company: 'Consultoria SST Alpha',
    });
    assert.equal(reg.status, 201);
    session = reg.cookie;
  });

  after(() => server.close());

  it('cria empresa cliente, isola dados via X-Organization-Id e sincroniza colaboradores', async () => {
    const orgRes = await call(base, '/organizations', 'POST', {
      name: 'Indústria Cliente Beta Ltda',
      cnpj: '12.345.678/0001-99',
      cnae: '2599-3/99',
      riskGrade: 3,
      technicalResponsible: { name: 'Dr. Marcos Silva', registry: 'CREA-SP 123456', uf: 'SP' },
    }, session);
    assert.equal(orgRes.status, 201, JSON.stringify(orgRes.body));
    const orgId = orgRes.body.id;

    const syncRes = await call(base, '/members/sync', 'POST', {
      members: [
        { name: 'Ana Operadora', email: 'ana@beta.test', registration: 'MAT-01' },
        { name: 'Bruno Soldador', email: 'bruno@beta.test', registration: 'MAT-02' },
      ],
    }, session, { 'X-Organization-Id': orgId });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.body.created, 2);

    // Não permite cadastrar nova empresa dentro do perfil de outra empresa cliente
    const nestedOrgRes = await call(base, '/organizations', 'POST', {
      name: 'Empresa Aninhada Indevida',
    }, session, { 'X-Organization-Id': orgId });
    assert.equal(nestedOrgRes.status, 403);

    // Empresa principal não enxerga colaboradores da empresa cliente Beta
    const rootMembers = await call(base, '/members', 'GET', null, session);
    assert.equal(rootMembers.body.length, 0);

    const betaMembers = await call(base, '/members', 'GET', null, session, { 'X-Organization-Id': orgId });
    assert.equal(betaMembers.body.length, 2);

    // Cria GHE formal na empresa cliente Beta
    const gheRes = await call(base, '/groups', 'POST', {
      name: 'GHE-01 Soldagem',
      gheCode: 'GHE-01',
      sector: 'Produção',
      roles: ['Soldador', 'Auxiliar de Solda'],
      workstationDescription: 'Soldagem MIG/MAG em bancada',
      memberIds: betaMembers.body.map((m) => m.id),
    }, session, { 'X-Organization-Id': orgId });
    assert.equal(gheRes.status, 201);
    assert.equal(gheRes.body.gheCode, 'GHE-01');
  });

  it('disponibiliza instrumento HSE publicado e calcula matriz 5x5 automaticamente', () => {
    const hse = instrumentForModel('HSE — indicador de estresse (português publicado)');
    assert.ok(hse);
    assert.equal(hse.id, 'hse-indicator-pt');
    assert.equal(hse.factors.length, 35);

    const validated = validateAssessment(
      {
        factor: 'demandas_quantitativas',
        title: 'Sobrecarga na linha',
        status: 'evaluated',
        context: 'Acúmulo em turno B',
        decision: 'Redistribuir metas',
        severity: 4,
        probability: 4,
      },
      { id: 'rep-1', published: true, result: [{ key: 'demandas_quantitativas' }] },
    );
    assert.equal(validated.riskScore, 16);
    assert.equal(validated.riskLevel, 'critico');
  });
});
