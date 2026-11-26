/**
 * WhatsApp Webhook Routes
 * Endpoint público que recebe mensagens entrantes do gateway WhatsApp
 * e orquestra a continuação das conversas de pesquisa.
 *
 * Rota: POST /webhook/whatsapp
 *
 * Autenticação: verificação de X-Webhook-Secret (opcional, mas recomendada em prod).
 * O endpoint é PÚBLICO (sem session cookie) por design — webhook externo.
 */

const express = require('express');
const { parseWebhook, healthCheck } = require('../services/whatsappGateway');

const router = express.Router();

/**
 * Verifica o secret do webhook se WA_WEBHOOK_SECRET estiver definido.
 * Implementação tolerante: se a variável não estiver configurada, aceita tudo
 * (para facilitar desenvolvimento local).
 */
function verifyWebhookSecret(req, res, next) {
  const secret = process.env.WA_WEBHOOK_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({ error: 'WA_WEBHOOK_SECRET não configurado.' });
    }
    return next();
  }

  const provided = req.headers['x-webhook-secret'] || req.headers['x-api-key'] || '';
  if (!provided || provided !== secret) {
    return res.status(403).json({ error: 'Webhook secret inválido.' });
  }
  next();
}

// ── WEBHOOK: recebe eventos do gateway externo (apenas log/telemetria) ───────

router.post('/webhook/whatsapp', verifyWebhookSecret, async (req, res) => {
  const parsed = parseWebhook(req.body);
  res.status(200).json({ ok: true, ignored: !parsed });
});

// ── HEALTH: status do gateway ────────────────────────────────────────────────

router.get('/webhook/whatsapp/health', async (req, res) => {
  const gwHealth = await healthCheck();
  res.json({
    gateway: gwHealth
  });
});

module.exports = router;

