const crypto = require('node:crypto');

const LOG_LEVEL = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'error' : 'info');
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function shouldLog(level) {
  return (LEVELS[level] || 20) >= (LEVELS[LOG_LEVEL] || 20);
}

function emit(level, msg, meta = {}) {
  if (!shouldLog(level)) return;
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    msg,
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

function sanitizeLoggedPath(value = '') {
  return String(value)
    .replace(/\/(?:api\/)?(?:respond|responder)\/[^/?#]+/gi, (match) => `${match.slice(0, match.lastIndexOf('/') + 1)}[redacted]`)
    .replace(/([?&]token=)[^&#]*/gi, '$1[redacted]');
}

function requestLogger(req, res, next) {
  const requestId = req.get('x-request-id') || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    emit(level, 'http_request', {
      requestId,
      method: req.method,
      path: sanitizeLoggedPath(req.originalUrl || req.url),
      status: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      accountId: req.account?.id || undefined,
    });
  });
  next();
}

module.exports = {
  debug: (msg, meta) => emit('debug', msg, meta),
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
  requestLogger,
  sanitizeLoggedPath,
};
