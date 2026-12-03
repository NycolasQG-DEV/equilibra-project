const path = require('node:path');
const fs = require('node:fs');
if (process.env.NODE_ENV == null && process.execArgv.includes('--watch')) process.env.NODE_ENV = 'development';
if (process.env.NODE_ENV !== 'test' && fs.existsSync(path.join(__dirname, '..', '.env'))) process.loadEnvFile(path.join(__dirname, '..', '.env'));
if (require.main === module) require('./config/writerLock').acquire();
const express = require('express');
const api = require('./routes/equilibraRoutes');
const storage = require('./config/equilibraStorage');
const { initializeStorage } = require('./config/equilibraStorage');

const app = express();
const port = Number(process.env.PORT) || 3000;
app.disable('x-powered-by');
// Render encaminha a requisição por um proxy; use o IP do cliente nos limites por IP.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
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
const assistant = require('./routes/assistantRoutes');
const logger = require('./config/logger');
const { createRateLimiter } = require('./config/rateLimiter');
const { createStorageCommitMiddleware } = require('./middleware/storageCommit');

app.use(logger.requestLogger);
app.use('/api', createStorageCommitMiddleware(storage));
app.use('/api/respond', createRateLimiter({ maxRequests: 600, windowMs: 15 * 60 * 1000 }));
app.use('/api/recovery', createRateLimiter({ maxRequests: 15, windowMs: 15 * 60 * 1000 }));
app.use('/api', require('./routes/recoveryRoutes'));
app.use('/api/management', management.createRouter(api.protectedRoute));
app.use('/api/evidence', evidence.createRouter(api.protectedRoute));
app.use('/api/assistant', assistant);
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
const { runDataMigration } = require('./services/dataMigration');

async function startServer() {
  if (process.env.NODE_ENV === 'production' && !storage.supabase.isEnabled()) {
    throw new Error('[FATAL] SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios em produção (modo JSON desabilitado).');
  }
  initializeStorage();
  if (storage.supabase.isEnabled()) {
    const ok = await storage.initSupabaseIfEnabled();
    if (!ok) throw new Error('[FATAL] Falha ao conectar a todas as tabelas do Supabase. Inicialização cancelada.');
  }
  try { runDataMigration(storage); } catch (e) { console.error('Aviso migração:', e.message); }
if (require.main === module) {
  let serverInstance = null;
  const shutdown = async (label, err, code = 1) => {
    if (err) console.error(`[FATAL] ${label}:`, err);
    try { await storage.flush(); } catch {}
    if (serverInstance) {
      serverInstance.close(() => process.exit(code));
      setTimeout(() => process.exit(code), 5000).unref();
    } else {
      process.exit(code);
    }
  };
  process.on('uncaughtException', (error) => shutdown('uncaughtException', error, 1));
  process.on('unhandledRejection', (reason) => shutdown('unhandledRejection', reason, 1));
  process.on('SIGINT', () => shutdown('SIGINT', null, 0));
  process.on('SIGTERM', () => shutdown('SIGTERM', null, 0));

  const scheduler = require('./services/scheduler');
  serverInstance = app.listen(port, () => {
    console.log(`Equilibra: http://localhost:${port}`);
    const run = () => { Promise.resolve(scheduler.tick()).catch((error) => console.error('Agendador indisponÃ­vel:', error.name)); };
    run(); setInterval(run, 60000).unref();
    if (process.env.NODE_ENV === 'development') {
      setInterval(() => scheduler.tickScheduledSurveys(), 1000).unref();
    }
  });
}
}
startServer();
module.exports = app;
