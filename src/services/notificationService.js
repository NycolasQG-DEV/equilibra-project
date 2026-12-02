const crypto = require('node:crypto');
const storage = require('../config/equilibraStorage');
const repo = require('../repositories/managementRepository');

function queueInWorkspace(workspace, { key, type, userId, actionId, reportId = null }) {
  workspace.notifications ||= [];
  if (workspace.notifications.some((item) => item.key === key)) return null;
  const recipient = storage.read('accounts').find((account) => account.id === userId && !account.disabled);
  const action = (workspace.actions || []).find((item) => item.id === actionId);
  const assessment = (workspace.assessments || []).find((item) => item.id === action?.assessmentId);
  const job = {
    id: crypto.randomUUID(), key, type, userId, actionId, reportId,
    to: recipient?.email || null,
    name: recipient?.name || 'responsável',
    actionTitle: action?.title || 'medida preventiva',
    riskTitle: assessment?.title || 'risco relacionado',
    dueDate: action?.dueDate || '',
    status: 'queued', attempts: 0, createdAt: new Date().toISOString(), nextAttemptAt: Date.now(),
  };
  workspace.notifications.push(job);
  return job;
}

function queueTeamAlertInWorkspace(workspace, accountId, { key, actionId, reportId = null }) {
  const recipients = storage.read('accounts').filter((account) => {
    const belongsToRoot = (account.organizationId || account.id) === accountId || account.id === accountId;
    return belongsToRoot && !account.disabled && ['owner', 'editor'].includes(account.role || 'owner');
  });
  const queued = [];
  for (const recipient of recipients) {
    const job = queueInWorkspace(workspace, {
      key: `${key}:${recipient.id}`,
      type: 'action_worsened',
      userId: recipient.id,
      actionId,
      reportId,
    });
    if (job) queued.push(job);
  }
  return queued;
}

async function dispatchQueuedNotifications(now = Date.now()) {
  for (const workspaceSnapshot of storage.read('management')) {
    const ready = (workspaceSnapshot.notifications || []).filter((item) =>
      ['queued', 'failed'].includes(item.status) && item.attempts < 3 && item.nextAttemptAt <= now,
    );
    for (const candidate of ready) {
      if (!candidate.to) {
        repo.transaction({ id: workspaceSnapshot.id, name: 'Sistema de notificações' }, 'notification.skipped', (data) => {
          const job = data.notifications?.find((item) => item.id === candidate.id);
          if (job) { job.status = 'skipped'; job.lastError = 'Conta sem e-mail ativo.'; }
          return { id: candidate.id };
        });
        await storage.flush();
        continue;
      }
      const job = repo.transaction({ id: workspaceSnapshot.id, name: 'Sistema de notificações' }, 'notification.sending', (data) => {
        data.notifications ||= [];
        const current = data.notifications.find((item) => item.id === candidate.id);
        if (!current || !['queued', 'failed'].includes(current.status)) return null;
        current.status = 'sending'; current.attempts += 1; current.lastAttemptAt = new Date(now).toISOString();
        return { ...current };
      });
      if (!job) continue;
      // Confirma o estado "sending" antes do efeito externo para evitar reenvio após reinício.
      await storage.flush();
      let result;
      try {
        const link = `${(process.env.APP_URL || 'https://equilibra.app').replace(/\/$/, '')}/${job.type === 'action_worsened' ? 'riscos' : 'acoes'}`;
        const kind = job.type === 'action_thanks'
          ? 'thanks'
          : job.type === 'action_worsened'
            ? 'worsened'
            : job.type === 'action_reminder'
              ? 'reminder'
              : 'assigned';
        result = await require('./emailService').sendActionNoticeEmail({
          to: job.to, name: job.name, actionTitle: job.actionTitle, riskTitle: job.riskTitle,
          dueDate: job.dueDate, link, kind,
        });
      } catch (error) { result = { ok: false, error: error.message }; }
      repo.transaction({ id: workspaceSnapshot.id, name: 'Sistema de notificações' }, 'notification.delivery_updated', (data) => {
        const current = data.notifications?.find((item) => item.id === job.id);
        if (!current) return { id: job.id };
        current.status = result.ok ? 'sent' : current.attempts >= 3 ? 'failed' : 'queued';
        current.sentAt = result.ok ? new Date().toISOString() : null;
        current.providerMessageId = result.messageId || null;
        current.lastError = result.ok ? null : String(result.error || 'Falha de envio').slice(0, 240);
        current.nextAttemptAt = result.ok ? null : now + (2 ** current.attempts) * 60000;
        return { id: job.id };
      });
      await storage.flush();
    }
  }
}

function recoverStuckNotifications(now = Date.now()) {
  for (const snapshot of storage.read('management')) {
    if (!(snapshot.notifications || []).some((item) => item.status === 'sending' && now - Date.parse(item.lastAttemptAt) > 15 * 60000)) continue;
    repo.transaction({ id: snapshot.id, name: 'Sistema de notificações' }, 'notification.delivery_unknown', (data) => {
      for (const item of data.notifications || []) {
        if (item.status === 'sending' && now - Date.parse(item.lastAttemptAt) > 15 * 60000) {
          item.status = 'unknown';
          item.lastError = 'Envio interrompido. Verifique antes de tentar novamente para evitar duplicidade.';
        }
      }
      return { id: snapshot.id };
    });
  }
}

module.exports = { queueInWorkspace, queueTeamAlertInWorkspace, dispatchQueuedNotifications, recoverStuckNotifications };
