const buckets = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets.entries()) {
    if (now > (v.resetAt || v.until || 0)) buckets.delete(k);
  }
}, 60000).unref();

function isTestRuntime() {
  return process.env.NODE_ENV === 'test' || process.execArgv.includes('--test');
}

function createRateLimiter({
  maxRequests,
  windowMs,
  keyFn,
  message = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  skipInTest = true,
}) {
  return (req, res, next) => {
    if (skipInTest && isTestRuntime()) return next();
    const key = keyFn ? keyFn(req) : `${req.ip || 'unknown'}:${req.baseUrl || req.path}`;
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || now > entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    next();
  };
}

function checkLoginAllowed(key, maxAttempts = 8) {
  const entry = buckets.get(`login:${key}`);
  if (!entry) return true;
  if (Date.now() > entry.until) {
    buckets.delete(`login:${key}`);
    return true;
  }
  return entry.count < maxAttempts;
}

function recordLoginFailure(key, windowMs = 15 * 60000) {
  const fullKey = `login:${key}`;
  const entry = buckets.get(fullKey) || { count: 0, until: Date.now() + windowMs };
  if (Date.now() > entry.until) {
    buckets.set(fullKey, { count: 1, until: Date.now() + windowMs });
  } else {
    entry.count += 1;
    entry.until = Date.now() + windowMs;
    buckets.set(fullKey, entry);
  }
}

function clearLoginFailures(key) {
  buckets.delete(`login:${key}`);
}

module.exports = {
  createRateLimiter,
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
};
