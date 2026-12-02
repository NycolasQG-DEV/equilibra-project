const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const nodemailer = require('nodemailer');

const projectEnvPath = path.join(__dirname, '..', '..', '.env');
if (process.env.NODE_ENV !== 'test' && typeof process.loadEnvFile === 'function' && fs.existsSync(projectEnvPath)) {
  process.loadEnvFile(projectEnvPath);
}

// ─── Gmail REST API (OAuth2 via HTTPS) ───────────────────────────────────────
// Envia diretamente pela API REST do Gmail (porta 443/HTTPS).
// Funciona em qualquer ambiente cloud — não usa portas SMTP.
let gmailOAuth2Client = null;
let gmailOAuth2ConfigFingerprint = '';

function cleanEnv(value) {
  return typeof value === 'string' ? value.trim().replace(/^['"]|['"]$/g, '') : '';
}

function getGmailOAuth2Client() {
  const cleanEnv = (v) => (typeof v === 'string' ? v.trim().replace(/^["']|["']$/g, '') : '');
  const clientId = cleanEnv(process.env.GOOGLE_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.GOOGLE_CLIENT_SECRET);
  const refreshToken = cleanEnv(process.env.GOOGLE_REFRESH_TOKEN);

  if (!clientId || !clientSecret || !refreshToken) {
    gmailOAuth2Client = null;
    gmailOAuth2ConfigFingerprint = '';
    return null;
  }

  const fingerprint = createHash('sha256')
    .update(`${clientId}\0${clientSecret}\0${refreshToken}`)
    .digest('hex');
  if (gmailOAuth2Client && gmailOAuth2ConfigFingerprint === fingerprint) return gmailOAuth2Client;

  const { google } = require('googleapis');
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, 'https://developers.google.com/oauthplayground');
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  gmailOAuth2Client = oauth2Client;
  gmailOAuth2ConfigFingerprint = fingerprint;
  console.log('[GMAIL-API] Cliente OAuth2 criado (REST API via HTTPS).');
  return gmailOAuth2Client;
}

/**
 * Envia e-mail usando a Gmail REST API diretamente (HTTPS, porta 443).
 * Não depende de SMTP — funciona no Render e em qualquer cloud hosting.
 */
async function sendViaGmailApi({ from, to, subject, text, html }) {
  const { google } = require('googleapis');
  const auth = getGmailOAuth2Client();
  const gmail = google.gmail({ version: 'v1', auth });

  // Monta o e-mail no formato RFC 2822
  const boundary = `boundary_${Date.now()}`;
  const rawLines = [
    ...(from ? [`From: ${from}`] : []),
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text).toString('base64'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html).toString('base64'),
    '',
    `--${boundary}--`
  ];

  const raw = Buffer.from(rawLines.join('\r\n'))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const result = await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw }
  });

  return result.data;
}

// ─── SMTP Fallback ───────────────────────────────────────────────────────────
// Usado somente quando as credenciais OAuth2 não estão disponíveis.
// Pode falhar em ambientes cloud que bloqueiam portas SMTP.
let cachedSmtpTransporter = null;
let cachedSmtpKey = '';

function getSmtpTransporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    const envPath = path.join(__dirname, '..', '..', '.env');
    if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
      try { process.loadEnvFile(envPath); } catch {}
    }
  }

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER ? process.env.SMTP_USER.trim() : undefined;
  const pass = process.env.SMTP_PASS ? process.env.SMTP_PASS.replace(/\s+/g, '') : undefined;

  if (!user || !pass) return null;

  const key = `${host}:${port}:${user}:${pass}`;
  if (cachedSmtpTransporter && cachedSmtpKey === key) return cachedSmtpTransporter;

  console.log(`[SMTP-CONFIG] Criando transporter SMTP: ${host}:${port} user=${user}`);
  cachedSmtpTransporter = nodemailer.createTransport({
    host, port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 8000,
    socketTimeout: 15000
  });
  cachedSmtpKey = key;
  return cachedSmtpTransporter;
}

/**
 * Verifica se um endereço ou ambiente é reservado para testes.
 * Evita disparos reais para domínios inexistentes que geram bounces (NXDOMAIN).
 */
function isTestEmailOrEnv(email) {
  if (process.execArgv.includes('--test') || process.env.NODE_ENV === 'test') {
    return true;
  }

  if (!email || typeof email !== 'string') return true;
  const lower = email.trim().toLowerCase();
  const domain = lower.split('@')[1];
  if (!domain) return true;

  const reservedTlds = ['.test', '.example', '.invalid', '.localhost'];
  if (reservedTlds.some((tld) => domain.endsWith(tld))) return true;

  const reservedDomains = [
    'example.com',
    'example.org',
    'example.net'
  ];
  if (reservedDomains.includes(domain)) return true;

  return false;
}

/**
 * Dispara e-mail com link individual de pesquisa para um colaborador via Google SMTP.
 * 
 * @param {Object} params
 * @param {string} params.to E-mail de destino
 * @param {string} params.name Nome do colaborador
 * @param {string} params.surveyTitle Título da pesquisa
 * @param {string} params.link Link único de resposta
 * @param {string} [params.cycle] Ciclo ou período
 * @returns {Promise<{ ok: boolean, dryRun?: boolean, error?: string }>}
 */
async function sendInviteEmail({ to, name, surveyTitle, link, cycle }) {
  if (!to || typeof to !== 'string' || !to.includes('@')) {
    return { ok: false, error: 'E-mail inválido ou ausente' };
  }

  const subject = `Convite para Pesquisa: ${surveyTitle || 'Condições de Trabalho'}`;

  // Se o e-mail for de teste/fictício ou se estivermos executando suíte de testes, não envia ao SMTP real
  if (isTestEmailOrEnv(to)) {
    console.log(`[EMAIL-TEST-SIMULATED] Destinatário de teste simulado: ${to} | Assunto: ${subject}`);
    return { ok: true, dryRun: true, simulated: true };
  }

  const esc = (v) => String(v || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeName = esc(name || 'colaborador(a)');
  const safeTitle = esc(surveyTitle);
  const safeCycle = esc(cycle);
  const safeLink = esc(link);

  const html = `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 24px; }
        .card { background-color: #ffffff; max-width: 560px; margin: 0 auto; border-radius: 12px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
        .logo { font-size: 20px; font-weight: 700; color: #4f46e5; margin-bottom: 24px; }
        h1 { font-size: 18px; color: #0f172a; margin-top: 0; margin-bottom: 16px; }
        p { font-size: 15px; line-height: 1.6; color: #334155; margin-bottom: 20px; }
        .btn-wrap { text-align: center; margin: 32px 0; }
        .btn { display: inline-block; background-color: #4f46e5; color: #ffffff !important; font-weight: 600; font-size: 15px; text-decoration: none; padding: 14px 28px; border-radius: 8px; }
        .footer { font-size: 12px; color: #94a3b8; text-align: center; margin-top: 32px; border-top: 1px solid #f1f5f9; padding-top: 16px; }
        .link-alt { word-break: break-all; font-size: 13px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="logo">Equilibra</div>
        <h1>Olá, ${safeName}!</h1>
        <p>Você foi convidado(a) a participar da pesquisa <strong>${safeTitle}</strong>${safeCycle ? ` (${safeCycle})` : ''}.</p>
        <p>Suas respostas são analisadas de forma coletiva e apoiam melhorias concretas nas condições do ambiente de trabalho.</p>
        
        <div class="btn-wrap">
          <a href="${safeLink}" class="btn" target="_blank" rel="noopener noreferrer">Responder Pesquisa</a>
        </div>

        <p class="link-alt">Se o botão acima não funcionar, copie e cole este endereço no seu navegador:<br><a href="${safeLink}">${safeLink}</a></p>

        <div class="footer">
          Mensagem automática da plataforma Equilibra.<br>Cada convite é individual e de uso único.
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `Olá, ${name || 'colaborador(a)'}!\n\nVocê foi convidado(a) a participar da pesquisa: ${surveyTitle}.\n\nPara responder, acesse o link abaixo:\n${link}\n\nSuas respostas são analisadas de forma coletiva.`;
  return sendTransactionalEmail({ to, subject, text, html });
}

/**
 * Dispara e-mails em lote para uma lista de links de pesquisa
 * 
 * @param {Object} survey Dados da pesquisa
 * @param {Array<{ email: string, name: string, link: string }>} links
 * @returns {Promise<{ dispatched: number, skipped: number, errors: number }>}
 */
async function dispatchSurveyViaEmail(survey, links = []) {
  let dispatched = 0;
  let skipped = 0;
  let errors = 0;
  let lastError = null;

  const validLinks = [];
  for (const item of links) {
    if (!item.email || !item.email.trim()) {
      skipped++;
    } else {
      validLinks.push(item);
    }
  }

  const results = await Promise.allSettled(
    validLinks.map((item) =>
      sendInviteEmail({
        to: item.email.trim(),
        name: item.name,
        surveyTitle: survey.title,
        link: item.link,
        cycle: survey.cycle
      })
    )
  );

  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.ok) {
      dispatched++;
    } else {
      errors++;
      const err = r.status === 'fulfilled' ? r.value.error : r.reason?.message;
      if (err) lastError = err;
    }
  }

  return { dispatched, skipped, errors, error: lastError };
}

async function sendTransactionalEmail({ to, subject, text, html }) {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, error: 'E-mail inválido ou ausente' };
  if (isTestEmailOrEnv(to)) return { ok: true, dryRun: true, simulated: true };
  const configuredFrom = cleanEnv(process.env.EMAIL_FROM) || cleanEnv(process.env.SMTP_FROM);
  if (process.env.RESEND_API_KEY) {
    if (!configuredFrom) return { ok: false, error: 'Configure EMAIL_FROM com um remetente verificado no provedor de e-mail.' };
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${cleanEnv(process.env.RESEND_API_KEY)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: configuredFrom, to: [to], subject, html, text }),
      });
      const data = await response.json().catch(() => ({}));
      return response.ok ? { ok: true, provider: 'resend', messageId: data.id } : { ok: false, error: data.message || data.error || `HTTP ${response.status}` };
    } catch (error) { return { ok: false, error: error.message }; }
  }
  let gmailError = null;
  if (getGmailOAuth2Client()) {
    if (!configuredFrom) {
      return { ok: false, error: 'Configure EMAIL_FROM com o endereço principal da conta Gmail ou um alias autorizado.' };
    }
    try {
      const data = await Promise.race([sendViaGmailApi({ from: configuredFrom, to, subject, text, html }), new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout Gmail API (20s)')), 20000))]);
      return { ok: true, provider: 'gmail', messageId: data.id };
    } catch (error) {
      gmailError = error?.message || 'Falha na API do Gmail';
      console.error(`[GMAIL-API-ERROR] Falha ao enviar para ${to}: ${gmailError}`);
    }
  }
  const transporter = getSmtpTransporter();
  if (!transporter) {
    if (gmailError) {
      const friendly = /invalid_grant/i.test(gmailError)
        ? 'Token OAuth do Gmail expirado ou revogado (invalid_grant). Renove GOOGLE_REFRESH_TOKEN no .env, defina SMTP_PASS ou configure RESEND_API_KEY.'
        : gmailError;
      return { ok: false, error: friendly };
    }
    return { ok: false, error: 'Nenhum provedor de e-mail está configurado.' };
  }
  try {
    const smtpFrom = configuredFrom || cleanEnv(process.env.SMTP_USER);
    const info = await Promise.race([transporter.sendMail({ from: smtpFrom, to, subject, text, html }), new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de envio excedido (15s)')), 15000))]);
    return { ok: true, provider: 'smtp', messageId: info.messageId };
  } catch (error) { return { ok: false, error: error.message }; }
}

const escapeHtml = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
async function sendTeamInvitationEmail({ to, name, company, role, jobTitle, link }) {
  const safeName = escapeHtml(name), safeCompany = escapeHtml(company), safeRole = escapeHtml(role), safeTitle = escapeHtml(jobTitle);
  const text = `Olá, ${name}. Você foi convidado para a equipe ${company} no Equilibra como ${role}${jobTitle ? ` (${jobTitle})` : ''}. Aceite o convite: ${link}`;
  return sendTransactionalEmail({ to, subject: `Convite para a equipe ${company} no Equilibra`, text,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#18181b"><h1>Convite para a equipe</h1><p>Olá, ${safeName}.</p><p>Você foi convidado para <strong>${safeCompany}</strong> no Equilibra.</p><p>Acesso: ${safeRole}${safeTitle ? ` · ${safeTitle}` : ''}</p><p><a href="${escapeHtml(link)}">Aceitar convite</a></p><p>O convite expira em sete dias.</p></div>` });
}
async function sendActionNoticeEmail({ to, name, actionTitle, riskTitle, dueDate, link, kind = 'assigned' }) {
  const safeName = escapeHtml(name), safeAction = escapeHtml(actionTitle), safeRisk = escapeHtml(riskTitle), safeDate = escapeHtml(dueDate), safeLink = escapeHtml(link);
  const thanks = kind === 'thanks';
  const worsened = kind === 'worsened';
  const subject = thanks
    ? 'Acompanhamento concluído no Equilibra'
    : worsened
      ? 'Alerta: piora observada no acompanhamento de medida'
      : kind === 'reminder'
        ? 'Lembrete de medida preventiva no Equilibra'
        : 'Nova medida preventiva atribuída a você';
  const heading = thanks
    ? 'Acompanhamento concluído'
    : worsened
      ? 'Alerta de piora no ciclo'
      : kind === 'reminder'
        ? 'Lembrete de medida'
        : 'Medida atribuída';
  const text = thanks
    ? `Olá, ${name}. O acompanhamento de “${actionTitle}” foi concluído. Obrigado pela execução. ${link}`
    : worsened
      ? `Olá, ${name}. O novo ciclo indicou piora no fator ligado à medida “${actionTitle}” (${riskTitle}). Revise e replaneje em ${link}`
      : `Olá, ${name}. Medida: ${actionTitle}. Risco relacionado: ${riskTitle}. Prazo: ${dueDate}. Acesse: ${link}`;
  return sendTransactionalEmail({ to, subject, text,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#18181b"><h1>${heading}</h1><p>Olá, ${safeName}.</p>${thanks ? `<p>O acompanhamento de <strong>${safeAction}</strong> foi concluído. Obrigado pela execução.</p>` : worsened ? `<p>O novo ciclo apontou piora no fator ligado à medida <strong>${safeAction}</strong> (risco: ${safeRisk}).</p>` : `<p><strong>${safeAction}</strong></p><p>Risco relacionado: ${safeRisk}</p><p>Prazo: ${safeDate}</p>`}<p><a href="${safeLink}">Abrir no Equilibra</a></p></div>` });
}

module.exports = {
  sendInviteEmail,
  dispatchSurveyViaEmail,
  sendTransactionalEmail,
  sendTeamInvitationEmail,
  sendActionNoticeEmail,
};

