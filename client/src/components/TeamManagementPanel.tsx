import React, { useCallback, useEffect, useState } from 'react';
import { del, get, post, put } from '../core/api';

type TeamRole = 'owner' | 'editor' | 'viewer' | 'action_responsible';

interface TeamUser {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  jobTitle?: string;
  disabled: boolean;
}

interface TeamInvitation {
  id: string;
  email: string;
  role: Exclude<TeamRole, 'owner'>;
  jobTitle?: string;
  expiresAt: number;
  token?: string;
}

interface ReminderSettings {
  enabled: boolean;
  daysBeforeDue: number;
  overdueIntervalDays: number;
}

interface NotificationJob {
  id: string;
  type: string;
  to?: string | null;
  actionTitle?: string;
  status: string;
  attempts: number;
  lastError?: string | null;
  createdAt: string;
  sentAt?: string | null;
}

const ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Administrador',
  editor: 'RH / SST',
  action_responsible: 'Responsável por medida',
  viewer: 'Consulta (somente leitura)',
};

export const TeamManagementPanel: React.FC = () => {
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Novo convite
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteJobTitle, setInviteJobTitle] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<TeamRole, 'owner'>>('action_responsible');
  const [inviting, setInviting] = useState(false);
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);

  // Configurações de lembrete e automação
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>({
    enabled: true,
    daysBeforeDue: 1,
    overdueIntervalDays: 7,
  });
  const [observationOnly, setObservationOnly] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [notifications, setNotifications] = useState<NotificationJob[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [teamRes, settingsRes, wsRes] = await Promise.all([
        get<{ users: TeamUser[]; invitations: TeamInvitation[] }>('/management/team'),
        get<{ reminderSettings: ReminderSettings; automationSettings: { observationOnly: boolean } }>(
          '/management/reminders/settings',
        ).catch(() => null),
        get<{ notifications?: NotificationJob[] }>('/management/workspace').catch(() => null),
      ]);
      setUsers(Array.isArray(teamRes?.users) ? teamRes.users : []);
      setInvitations(Array.isArray(teamRes?.invitations) ? teamRes.invitations : []);
      setNotifications(Array.isArray(wsRes?.notifications) ? wsRes.notifications.slice(0, 12) : []);
      if (settingsRes?.reminderSettings) setReminderSettings(settingsRes.reminderSettings);
      if (settingsRes?.automationSettings) setObservationOnly(Boolean(settingsRes.automationSettings.observationOnly));
    } catch (err: any) {
      setError(err?.message || 'Não foi possível carregar a equipe.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      setError('Informe o e-mail do convidado.');
      return;
    }
    try {
      setInviting(true);
      setError(null);
      setNotice(null);
      setLastInviteLink(null);
      const res = await post<{
        id: string;
        emailSent: boolean;
        emailError?: string;
        token?: string;
      }>('/management/team/invitations', {
        email: inviteEmail.trim(),
        role: inviteRole,
        jobTitle: inviteJobTitle.trim(),
      });
      if (res?.token) {
        setLastInviteLink(`${window.location.origin}/?invite=${res.token}`);
      }
      setNotice(
        res?.emailSent
          ? 'Convite criado e e-mail enviado ao colaborador.'
          : `Convite criado, mas o e-mail não foi enviado (${res?.emailError || 'provedor indisponível'}). Copie o link abaixo.`,
      );
      setInviteEmail('');
      setInviteJobTitle('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível enviar o convite.');
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateMember = async (member: TeamUser, patch: Partial<TeamUser>) => {
    if (member.role === 'owner') return;
    try {
      setError(null);
      setNotice(null);
      await put(`/management/team/${member.id}`, {
        role: patch.role ?? member.role,
        jobTitle: patch.jobTitle ?? member.jobTitle ?? '',
        disabled: patch.disabled ?? member.disabled,
      });
      setNotice(`Permissões de ${member.name} atualizadas.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível atualizar o membro.');
    }
  };

  const handleRemoveMember = async (member: TeamUser) => {
    if (member.role === 'owner') return;
    if (
      !window.confirm(
        `Remover ${member.name} da equipe? Medidas já atribuídas manterão o histórico e o nome do responsável.`,
      )
    ) {
      return;
    }
    try {
      setError(null);
      await del(`/management/team/${member.id}`);
      setNotice(`${member.name} removido. Histórico das medidas preservado.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível remover o membro.');
    }
  };

  const handleRevokeInvite = async (inv: TeamInvitation) => {
    try {
      setError(null);
      await del(`/management/team/invitations/${inv.id}`);
      setNotice('Convite revogado.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível revogar o convite.');
    }
  };

  const handleSaveAutomation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingSettings(true);
      setError(null);
      await put('/management/reminders/settings', {
        ...reminderSettings,
        observationOnly,
      });
      setNotice('Regras de lembretes e acompanhamento salvas.');
    } catch (err: any) {
      setError(err?.message || 'Não foi possível salvar as regras.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRetryNotification = async (job: NotificationJob) => {
    try {
      setRetryingId(job.id);
      setError(null);
      await post(`/management/notifications/${job.id}/retry`, {});
      setNotice('Nova tentativa de envio executada.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível reenviar o aviso.');
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="alert alert-danger text-xs" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success text-xs" role="status">
          {notice}
        </div>
      )}
      {lastInviteLink && (
        <div className="notice-box notice-box--info text-xs flex items-center justify-between gap-2 flex-wrap">
          <span className="truncate max-w-md">{lastInviteLink}</span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={() => {
              navigator.clipboard.writeText(lastInviteLink);
              setNotice('Link de convite copiado.');
            }}
          >
            Copiar link
          </button>
        </div>
      )}

      {/* Convidar membro */}
      <form onSubmit={handleInvite} className="card p-5 bg-surface border border-border space-y-4">
        <div>
          <h3 className="font-semibold text-sm m-0">Convidar pessoa para a equipe</h3>
          <p className="text-xs color-text-muted m-0 mt-1">
            Separe cargo (função na empresa) de permissão (o que pode acessar na plataforma).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="label text-xs font-semibold block mb-1" htmlFor="team-invite-email">
              E-mail *
            </label>
            <input
              id="team-invite-email"
              type="email"
              className="input w-full text-sm"
              placeholder="nome@empresa.com.br"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label text-xs font-semibold block mb-1" htmlFor="team-invite-job">
              Cargo / Função
            </label>
            <input
              id="team-invite-job"
              type="text"
              className="input w-full text-sm"
              placeholder="Ex.: Gerente de Operações"
              value={inviteJobTitle}
              onChange={(e) => setInviteJobTitle(e.target.value)}
              maxLength={100}
            />
          </div>
          <div>
            <label className="label text-xs font-semibold block mb-1" htmlFor="team-invite-role">
              Permissão *
            </label>
            <select
              id="team-invite-role"
              className="input w-full text-sm"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as Exclude<TeamRole, 'owner'>)}
            >
              <option value="action_responsible">Responsável por medida (executa atribuições)</option>
              <option value="editor">RH / SST (coordena riscos e medidas)</option>
              <option value="viewer">Consulta (somente leitura agregada)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary btn-sm" disabled={inviting}>
            <i className="fa-solid fa-paper-plane mr-1.5" aria-hidden="true" />
            {inviting ? 'Convidando...' : 'Enviar convite por e-mail'}
          </button>
        </div>
      </form>

      {/* Membros atuais */}
      <div className="card p-5 bg-surface border border-border space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm m-0">Membros da equipe ({users.length})</h3>
        </div>
        {loading ? (
          <div className="skeleton h-20 rounded-lg" />
        ) : (
          <div className="divide-y divide-border">
            {users.map((member) => (
              <div key={member.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <strong className="color-text-primary">{member.name}</strong>
                    {member.jobTitle && <span className="badge badge-neutral text-[10px]">{member.jobTitle}</span>}
                    {member.disabled && <span className="badge badge-danger text-[10px]">Desativado</span>}
                  </div>
                  <span className="color-text-muted block">{member.email}</span>
                </div>

                {member.role === 'owner' ? (
                  <span className="badge badge-primary text-[10px]">{ROLE_LABELS.owner}</span>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className="input input-sm text-xs"
                      aria-label={`Permissão de ${member.name}`}
                      value={member.role}
                      onChange={(e) => void handleUpdateMember(member, { role: e.target.value as TeamRole })}
                    >
                      <option value="editor">{ROLE_LABELS.editor}</option>
                      <option value="action_responsible">{ROLE_LABELS.action_responsible}</option>
                      <option value="viewer">{ROLE_LABELS.viewer}</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => void handleUpdateMember(member, { disabled: !member.disabled })}
                    >
                      {member.disabled ? 'Reativar' : 'Desativar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs color-danger"
                      onClick={() => void handleRemoveMember(member)}
                      title="Remover conta"
                    >
                      <i className="fa-solid fa-trash-can" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Convites pendentes */}
      {invitations.length > 0 && (
        <div className="card p-5 bg-surface border border-border space-y-3">
          <h3 className="font-semibold text-sm m-0">Convites pendentes ({invitations.length})</h3>
          <div className="divide-y divide-border">
            {invitations.map((inv) => (
              <div key={inv.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <strong>{inv.email}</strong>
                  <span className="ml-2 badge badge-neutral text-[10px]">{ROLE_LABELS[inv.role]}</span>
                  {inv.jobTitle && <span className="ml-1 color-text-muted">· {inv.jobTitle}</span>}
                </div>
                <div className="flex items-center gap-2">
                  {inv.token && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/?invite=${inv.token}`);
                        setNotice('Link de convite copiado.');
                      }}
                    >
                      Copiar link
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs color-danger"
                    onClick={() => void handleRevokeInvite(inv)}
                  >
                    Revogar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Regras de Lembretes e Comparação de Ciclos */}
      <form onSubmit={handleSaveAutomation} className="card p-5 bg-surface border border-border space-y-4">
        <div>
          <h3 className="font-semibold text-sm m-0">Lembretes e Acompanhamento Automático</h3>
          <p className="text-xs color-text-muted m-0 mt-1">
            Configure avisos de prazo e se novos ciclos encerram medidas mensuráveis automaticamente.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="label font-semibold block mb-1" htmlFor="rem-before">
              Dias antes do prazo para lembrar
            </label>
            <input
              id="rem-before"
              type="number"
              min={0}
              max={14}
              className="input w-full text-sm"
              value={reminderSettings.daysBeforeDue}
              onChange={(e) =>
                setReminderSettings((prev) => ({ ...prev, daysBeforeDue: Number(e.target.value) }))
              }
            />
          </div>
          <div>
            <label className="label font-semibold block mb-1" htmlFor="rem-overdue">
              Frequência de lembrete em atraso (dias)
            </label>
            <input
              id="rem-overdue"
              type="number"
              min={1}
              max={30}
              className="input w-full text-sm"
              value={reminderSettings.overdueIntervalDays}
              onChange={(e) =>
                setReminderSettings((prev) => ({ ...prev, overdueIntervalDays: Number(e.target.value) }))
              }
            />
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={reminderSettings.enabled}
              onChange={(e) => setReminderSettings((prev) => ({ ...prev, enabled: e.target.checked }))}
            />
            <span>Enviar lembretes automáticos por e-mail para responsáveis com prazo próximo ou vencido</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={observationOnly}
              onChange={(e) => setObservationOnly(e.target.checked)}
            />
            <span>
              Modo observação na comparação de ciclos (calcula e registra resultado sem concluir a medida automaticamente)
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button type="submit" className="btn btn-secondary btn-sm" disabled={savingSettings}>
            {savingSettings ? 'Salvando...' : 'Salvar regras'}
          </button>
        </div>
      </form>

      {/* Registro de envios, falhas e novas tentativas */}
      {notifications.length > 0 && (
        <div className="card p-5 bg-surface border border-border space-y-3">
          <h3 className="font-semibold text-sm m-0">Histórico de E-mails e Lembretes</h3>
          <div className="divide-y divide-border text-xs">
            {notifications.map((job) => {
              const statusLabel =
                job.status === 'sent'
                  ? 'Enviado'
                  : job.status === 'failed'
                    ? 'Falhou'
                    : job.status === 'unknown'
                      ? 'Status incerto'
                      : job.status === 'skipped'
                        ? 'Ignorado'
                        : 'Na fila';
              const badgeClass =
                job.status === 'sent'
                  ? 'badge-success'
                  : job.status === 'failed' || job.status === 'unknown'
                    ? 'badge-danger'
                    : 'badge-neutral';
              return (
                <div key={job.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`badge ${badgeClass} text-[10px]`}>{statusLabel}</span>
                      <strong>{job.actionTitle || 'Notificação'}</strong>
                      <span className="color-text-muted">({job.attempts} tentativa{job.attempts === 1 ? '' : 's'})</span>
                    </div>
                    <div className="color-text-muted">
                      {job.to || 'Sem destinatário'} · {new Date(job.createdAt).toLocaleDateString('pt-BR')}
                      {job.lastError ? ` · Erro: ${job.lastError}` : ''}
                    </div>
                  </div>
                  {['failed', 'unknown', 'queued'].includes(job.status) && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={retryingId === job.id}
                      onClick={() => void handleRetryNotification(job)}
                    >
                      {retryingId === job.id ? 'Reenviando...' : 'Tentar novamente'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
