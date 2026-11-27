const crypto = require('node:crypto');
const { read, write } = require('../config/equilibraStorage');

const SESSION_DURATION_MS = 7 * 86400000; // 7 dias
const ROTATE_AFTER_MS = 24 * 60 * 60 * 1000; // Rotaciona token após 24h de uso

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function sendSessionCookie(res, token) {
  res.cookie('equilibra_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DURATION_MS,
  });
}

function createSession(accountId, res) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const sessions = read('sessions').filter((s) => s.expiresAt > now);
  sessions.push({
    id: crypto.randomUUID(),
    accountId,
    tokenHash: hashToken(token),
    createdAt: now,
    rotatedAt: now,
    expiresAt: now + SESSION_DURATION_MS,
  });
  write('sessions', sessions);
  if (res) sendSessionCookie(res, token);
  return token;
}

function findActiveSession(token) {
  if (!token) return null;
  const tokenH = hashToken(token);
  const now = Date.now();
  return read('sessions').find((s) => s.tokenHash === tokenH && s.expiresAt > now) || null;
}

function maybeRotateSession(session, res) {
  if (!session || !res) return;
  const now = Date.now();
  const lastRotated = session.rotatedAt || session.createdAt || 0;
  if (lastRotated && now - lastRotated < ROTATE_AFTER_MS) return;

  const newToken = crypto.randomBytes(32).toString('hex');
  const sessions = read('sessions').filter((s) => s.expiresAt > now);
  const target = sessions.find((s) => s.tokenHash === session.tokenHash);
  if (!target) return;

  target.tokenHash = hashToken(newToken);
  target.rotatedAt = now;
  target.expiresAt = now + SESSION_DURATION_MS;
  write('sessions', sessions);
  sendSessionCookie(res, newToken);
}

function revokeSession(token, res) {
  if (token) {
    const tokenH = hashToken(token);
    write('sessions', read('sessions').filter((s) => s.tokenHash !== tokenH));
  }
  if (res) res.clearCookie('equilibra_session', { path: '/' });
}

module.exports = {
  SESSION_DURATION_MS,
  ROTATE_AFTER_MS,
  hashToken,
  sendSessionCookie,
  createSession,
  findActiveSession,
  maybeRotateSession,
  revokeSession,
};
