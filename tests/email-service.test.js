const assert = require('node:assert/strict');
const test = require('node:test');

process.env.NODE_ENV = 'test';
const { sendTransactionalEmail } = require('../src/services/emailService');

test('simula envio de e-mail durante testes e nunca chama provedor externo', async () => {
  const result = await sendTransactionalEmail({
    to: `convite-${Date.now()}@test.com`,
    subject: 'Convite de teste',
    text: 'Mensagem de teste',
    html: '<p>Mensagem de teste</p>',
  });

  assert.deepEqual(result, { ok: true, dryRun: true, simulated: true });
});
