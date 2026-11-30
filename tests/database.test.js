'use strict';

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const express = require('express');
const supabase = require('../src/config/supabaseClient');
const { createStorageCommitMiddleware } = require('../src/middleware/storageCommit');
const { normalizeOrganizationContext } = require('../src/domain/organizationContext');
const { validCnpj } = require('../src/routes/organizationRoutes');

function fakeClient({ rows = {}, selectError = null, upsertError = null, deleteError = null } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        select() {
          return {
            async range(from, to) {
              calls.push({ action: 'select', table, from, to });
              if (selectError === table) return { data: null, error: { message: 'table unavailable' } };
              return { data: (rows[table] || []).slice(from, to + 1), error: null };
            },
          };
        },
        async upsert(batch) {
          calls.push({ action: 'upsert', table, count: batch.length });
          return { error: upsertError === table ? { message: 'write denied' } : null };
        },
        delete() {
          return {
            async in(_column, ids) {
              calls.push({ action: 'delete', table, count: ids.length });
              return { error: deleteError === table ? { message: 'delete denied' } : null };
            },
          };
        },
      };
    },
  };
}

describe('persistência Supabase', () => {
  it('pagina todas as linhas acima do limite padrão', async () => {
    const client = fakeClient({ rows: { accounts: Array.from({ length: 5 }, (_, index) => ({ id: `a${index}`, data: { name: `Conta ${index}` } })) } });
    const data = await supabase.loadAll(client, { pageSize: 2, timeoutMs: 1000 });
    assert.equal(data.accounts.length, 5);
    assert.equal(data.accounts[4].id, 'a4');
    assert.equal(client.calls.filter((call) => call.action === 'select' && call.table === 'accounts').length, 3);
  });

  it('falha ao carregar tabela ausente em vez de fingir coleção vazia', async () => {
    const client = fakeClient({ selectError: 'groups' });
    await assert.rejects(supabase.loadAll(client, { pageSize: 2, timeoutMs: 1000 }), /Falha ao ler tabela "groups"/);
  });

  it('propaga erros finais de escrita para o chamador', async () => {
    const client = fakeClient({ upsertError: 'members' });
    await assert.rejects(
      supabase.syncManyDiff({ members: [] }, { members: [{ id: 'm1', accountId: 'a1' }] }, client),
      /Upsert "members": write denied/
    );
    assert.equal(supabase.getSyncStats().pending, 0);
    assert.equal(client.calls.filter((call) => call.action === 'upsert').length, 3);
  });

  it('propaga falha ao apagar registros durante sincronização', async () => {
    const client = fakeClient({ deleteError: 'surveys' });
    await assert.rejects(
      supabase.syncManyDiff({ surveys: [{ id: 's1' }] }, { surveys: [] }, client),
      /Falha ao deletar lote de "surveys": delete denied/
    );
  });
});

describe('integridade do contexto empresarial', () => {
  it('valida dígitos verificadores do CNPJ e rejeita repetições', () => {
    assert.equal(validCnpj('11.222.333/0001-81'), true);
    assert.equal(validCnpj('12.ABC.345/01DE-35'), true);
    assert.equal(validCnpj('12.ABC.345/01DE-36'), false);
    assert.equal(validCnpj('11.222.333/0001-80'), false);
    assert.equal(validCnpj('00.000.000/0000-00'), false);
  });

  it('normaliza contexto para tamanho e listas controlados', () => {
    const context = normalizeOrganizationContext({
      sector: ' Indústria ', mainActivity: ' Fabricação ', employeeRange: '20-99',
      shifts: ['Noturno', 'Noturno', '  '], recentChanges: 'x'.repeat(2500),
    });
    assert.equal(context.sector, 'Indústria');
    assert.deepEqual(context.shifts, ['Noturno']);
    assert.equal(context.recentChanges.length, 2000);
  });
});

describe('resposta HTTP após gravação', () => {
  it('retorna erro recuperável em vez de confirmar gravação que falhou', async () => {
    const app = express();
    app.use('/api', createStorageCommitMiddleware({
      supabase: { isEnabled: () => true },
      flush: () => Promise.reject(new Error('database unavailable')),
    }));
    app.post('/api/write', (_req, res) => res.status(201).json({ saved: true }));
    const server = app.listen(0);
    try {
      await new Promise((resolve) => server.once('listening', resolve));
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/write`, { method: 'POST' });
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'Não foi possível confirmar a operação no banco. Tente novamente.' });
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
