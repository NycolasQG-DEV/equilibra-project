const path = require('node:path');
const fs = require('node:fs');
if (fs.existsSync(path.join(__dirname, '..', '.env'))) process.loadEnvFile(path.join(__dirname, '..', '.env'));
if (require.main === module) require('./config/writerLock').acquire();
const express = require('express');
const api = require('./routes/equilibraRoutes');
const { initializeStorage } = require('./config/equilibraStorage');

const app = express();
const port = Number(process.env.PORT) || 3000;
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));
app.use((request, response, next) => {
  response.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const origin = request.get('origin');
    if (origin) {
      try { if (new URL(origin).host !== request.get('host')) return response.status(403).json({ error: 'Origem nÃ£o autorizada.' }); }
      catch { return response.status(403).json({ error: 'Origem nÃ£o autorizada.' }); }
    }
    if (!request.is('application/json') && request.get('content-type')?.split(';')[0].trim() !== 'application/json') return response.status(415).json({ error: 'Envie JSON.' });
  }
  next();
});
const management = require('./routes/managementRoutes');
const evidence = require('./routes/evidenceRoutes');

// Rate limiter em memória para endpoints públicos sensíveis (auth, respond, recovery)
const rateBuckets = new Map();
function rateLimit(maxRequests, windowMs) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test' || process.execArgv.includes('--test')) return next();
    const key = `${req.ip || 'unknown'}:${req.baseUrl || req.path.split('/').slice(0, 3).join('/')}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
    }
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateBuckets.entries()) if (now > v.resetAt) rateBuckets.delete(k);
}, 60000).unref();

app.use('/api/auth', rateLimit(30, 15 * 60 * 1000));
app.use('/api/respond', rateLimit(600, 15 * 60 * 1000));
app.use('/api/recovery', rateLimit(15, 15 * 60 * 1000));
app.post('/api/billing/webhook', management.webhook);
app.use('/api', require('./routes/recoveryRoutes'));
app.use('/api/management', management.createRouter(api.protectedRoute));
app.use('/api/evidence', evidence.createRouter(api.protectedRoute));
app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint não encontrado.' }));
// Servir a aplicação React (dist/client gerado pelo Vite)
const clientDist = path.join(__dirname, '..', 'dist', 'client');
const distIndex = path.join(clientDist, 'index.html');

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
} else {
  console.warn('[Servidor] dist/client não encontrado — execute npm run build antes de iniciar em produção.');
}
app.get('/health', (_request, response) => {
  const sync = storage.supabase?.isEnabled()
    ? storage.supabase.getSyncStats()
    : { mode: 'local_json' };
  response.json({ status: 'ok', sync });
});
app.get('*path', (_request, response) => {
  if (fs.existsSync(distIndex)) {
    response.sendFile(distIndex);
  } else {
    response.status(503).send('Aplicação não compilada. Execute npm run build.');
  }
});
app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && 'body' in error) return response.status(400).json({ error: 'JSON invÃ¡lido.' });
  console.error(error);
  response.status(500).json({ error: 'Erro interno do servidor.' });
});
const storage = require('./config/equilibraStorage');
const { runDataMigration } = require('./services/dataMigration');
async function startServer() {
  initializeStorage();
  // Inicialização obrigatória do Supabase antes de abrir o servidor
  if (storage.initSupabaseIfEnabled) {
    try {
      await storage.initSupabaseIfEnabled();
    } catch (err) {
      console.error('[Supabase] Falha ao sincronizar inicialização:', err.message);
    }
  }
  try { runDataMigration(storage); } catch (e) { console.error('Aviso migração:', e.message); }
if (require.main === module) {
  let serverInstance = null;
  const shutdown = (label, err) => {
    console.error(`[FATAL] ${label}:`, err);
    if (serverInstance) {
      serverInstance.close(() => process.exit(1));
      setTimeout(() => process.exit(1), 5000).unref();
    } else {
      process.exit(1);
    }
  };
  process.on('uncaughtException', (error) => shutdown('uncaughtException', error));
  process.on('unhandledRejection', (reason) => shutdown('unhandledRejection', reason));

  const scheduler = require('./services/scheduler');
  serverInstance = app.listen(port, () => {
    console.log(`Equilibra: http://localhost:${port}`);
    const run = () => { try { scheduler.tick(); } catch (error) { console.error('Agendador indisponÃ­vel:', error.name); } };
    run(); setInterval(run, 60000).unref();
  });
}
}
startServer();
module.exports = app;
