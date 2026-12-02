import React, { useCallback, useEffect, useState } from 'react';
import { get, post } from '../core/api';
import { GuidedEmptyState } from '../components/GuidedEmptyState';

type Status = 'planned' | 'in_progress' | 'implemented' | 'effective' | 'ineffective' | 'cancelled';

interface ActionItem {
  id: string;
  assessmentId: string;
  title: string;
  description: string;
  instructions?: string;
  owner: string;
  ownerUserId?: string | null;
  ownerActive?: boolean;
  dueDate: string;
  reviewDate: string;
  successCriteria: string;
  evaluationMode?: 'automatic_threshold' | 'technical_review';
  status: Status;
  version: number;
  priority: 'low' | 'medium' | 'high';
  implementationRecord?: { description: string; completedAt: string; url?: string | null; actor?: string | null } | null;
  reviewOutcome?: {
    outcome?: string;
    baselineScore?: number | null;
    measurementScore?: number | null;
    delta?: number | null;
    threshold?: number;
    ruleApplied?: string;
    evaluatedAt?: string;
    needsTechnicalReview?: boolean;
  } | null;
  latestMeasurementNote?: string | null;
}

interface AssessmentItem {
  id: string;
  title: string;
  factor: string;
  groupExposed?: string;
  context?: string;
}

interface NotificationItem {
  id: string;
  type: string;
  actionId?: string;
  status: string;
  createdAt: string;
  sentAt?: string | null;
}

interface Props {
  onOpenRisk: (assessmentId?: string) => void;
  role?: string;
}

const STATUS_LABEL: Record<Status, string> = {
  planned: 'Planejada',
  in_progress: 'Em execução',
  implemented: 'Aguardando novo ciclo',
  effective: 'Concluída',
  ineffective: 'Revisão necessária',
  cancelled: 'Cancelada',
};

function dateKey(value?: string): string {
  if (!value) return '';
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] || '';
}

function formatDate(value?: string): string {
  const key = dateKey(value);
  if (!key) return 'Data não informada';
  const [year, month, day] = key.split('-');
  return `${day}/${month}/${year}`;
}

export const ActionsView: React.FC<Props> = ({ onOpenRisk, role }) => {
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [implementationId, setImplementationId] = useState<string | null>(null);
  const [completedAt, setCompletedAt] = useState(new Date().toLocaleDateString('sv-SE'));
  const [description, setDescription] = useState('');
  const [implementationUrl, setImplementationUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<'active' | 'waiting' | 'closed'>('active');

  const isResponsible = role === 'action_responsible';
  const isViewer = role === 'viewer';

  const load = useCallback(async () => {
    try {
      setError(null);
      const workspace = await get<{
        actions?: ActionItem[];
        assessments?: AssessmentItem[];
        notifications?: NotificationItem[];
      }>('/management/workspace');
      setActions(Array.isArray(workspace.actions) ? workspace.actions : []);
      setAssessments(Array.isArray(workspace.assessments) ? workspace.assessments : []);
      setNotifications(Array.isArray(workspace.notifications) ? workspace.notifications : []);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível carregar as medidas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startAction = async (action: ActionItem) => {
    try {
      setError(null);
      await post(`/management/actions/${action.id}/start`, { version: action.version });
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível iniciar a medida.');
    }
  };

  const saveImplementation = async (action: ActionItem) => {
    if (!description.trim()) {
      setError('Descreva em uma frase o que foi executado.');
      return;
    }
    try {
      setSaving(true);
      setError(null);
      await post(`/management/actions/${action.id}/implementation`, {
        completedAt,
        description: description.trim(),
        ...(implementationUrl.trim() ? { url: implementationUrl.trim() } : {}),
        version: action.version,
      });
      setImplementationId(null);
      setDescription('');
      setImplementationUrl('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível registrar a execução.');
    } finally {
      setSaving(false);
    }
  };

  const todayStr = new Date().toLocaleDateString('sv-SE');
  const plannedCount = actions.filter((item) => item.status === 'planned').length;
  const executingCount = actions.filter((item) => item.status === 'in_progress').length;
  const waitingCount = actions.filter((item) => item.status === 'implemented').length;
  const closedCount = actions.filter((item) => ['effective', 'ineffective', 'cancelled'].includes(item.status)).length;
  const visible = actions.filter((action) => {
    if (filter === 'waiting') return action.status === 'implemented';
    if (filter === 'closed') return ['effective', 'ineffective', 'cancelled'].includes(action.status);
    return ['planned', 'in_progress'].includes(action.status);
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{isResponsible ? 'Minhas medidas' : 'Medidas'}</h1>
          <p className="page-subtitle">{isResponsible ? 'Veja o que precisa fazer agora.' : 'Acompanhamento contínuo entre pesquisas.'}</p>
        </div>
      </div>

      <div className="action-status-overview" aria-label="Resumo das medidas">
        <div><span>Planejadas</span><strong>{plannedCount}</strong></div>
        <div><span>Em execução</span><strong>{executingCount}</strong></div>
        <div><span>Aguardando ciclo</span><strong>{waitingCount}</strong></div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}

      {!isResponsible && actions.some((a) => a.status === 'ineffective' || a.reviewOutcome?.outcome === 'worsened') && (
        <div className="notice-box notice-box--warn" role="status">
          <i className="fa-solid fa-triangle-exclamation notice-icon" aria-hidden="true" />
          <span><strong>Revisão necessária:</strong> uma medida não atingiu o resultado esperado.</span>
        </div>
      )}

      <div className="filter-tabs" role="tablist" aria-label="Filtrar medidas">
        {([
          ['active', 'A fazer', plannedCount + executingCount],
          ['waiting', 'Aguardando ciclo', waitingCount],
          ['closed', 'Concluídas', closedCount],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            className={`filter-tab ${filter === key ? 'active' : ''}`}
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
            <span className="filter-tab-count">{count}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="skeleton-list">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton skeleton-row" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <GuidedEmptyState
          icon="fa-list-check"
          title={actions.length
            ? filter === 'active' ? 'Nenhuma medida para executar agora'
              : filter === 'waiting' ? 'Nenhuma medida aguardando ciclo'
                : 'Nenhuma medida concluída'
            : 'Nenhuma medida criada'}
          description={
            actions.length
              ? filter === 'active'
                ? 'Medidas implantadas continuam sendo acompanhadas após as próximas pesquisas.'
                : filter === 'waiting'
                  ? 'Uma medida aparecerá aqui depois que sua execução for registrada.'
                  : 'As medidas avaliadas como eficazes, ineficazes ou canceladas aparecem aqui.'
              : isResponsible
                ? 'Quando uma medida for atribuída a você, ela aparecerá aqui.'
                : 'Avalie um risco para decidir se uma medida é necessária.'
          }
          primaryAction={
            isResponsible || isViewer
              ? undefined
              : actions.length ? undefined : { label: 'Ver riscos', icon: 'fa-shield-halved', onClick: () => onOpenRisk() }
          }
        />
      ) : (
        <div className="risk-action-list">
          {visible.map((action) => {
            const assessment = assessments.find((item) => item.id === action.assessmentId);
            const actionReminders = notifications.filter((n) => n.actionId === action.id);
            const needsTechnicalReview = Boolean(action.reviewOutcome?.needsTechnicalReview);
            const overdue =
              !['effective', 'ineffective', 'cancelled'].includes(action.status) &&
              action.status !== 'implemented' &&
              Boolean(dateKey(action.dueDate) && dateKey(action.dueDate) < todayStr);
            return (
              <article className="risk-action-card" key={action.id}>
                <div className="risk-action-heading">
                  <div>
                    <span className={`status-pill status-pill--action ${overdue ? 'status-pill--overdue' : ''}`}>
                      {overdue ? 'Prazo vencido' : needsTechnicalReview ? 'Revisão técnica' : STATUS_LABEL[action.status]}
                    </span>
                    <h2>{action.title}</h2>
                  </div>
                  {!isResponsible && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => onOpenRisk(action.assessmentId)}
                    >
                      Abrir risco <i className="fa-solid fa-arrow-up-right-from-square ml-1" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {action.description && <p className="risk-action-description">{action.description}</p>}

                <div className="risk-action-meta">
                  <div><span>Risco</span><strong>{assessment?.title || 'Avaliação vinculada'}</strong></div>
                  <div><span>Responsável</span><strong>{action.owner}{action.ownerActive === false ? ' · conta inativa' : ''}</strong></div>
                  <div><span>Prazo</span><strong>{formatDate(action.dueDate)}</strong></div>
                </div>

                {action.status === 'implemented' && (
                  <div className="risk-action-next-step">
                    <i className={`fa-solid ${needsTechnicalReview ? 'fa-user-check' : 'fa-rotate'}`} aria-hidden="true" />
                    <span>{needsTechnicalReview ? 'Revisão técnica pendente' : 'Aguardando pesquisa comparável'}</span>
                    {!needsTechnicalReview && <small>A plataforma compara o resultado automaticamente.</small>}
                  </div>
                )}

                {(action.instructions || action.successCriteria || action.implementationRecord || action.reviewOutcome || action.latestMeasurementNote || actionReminders.length > 0 || (isResponsible && assessment?.context)) && (
                  <details className="risk-action-details">
                    <summary>Ver detalhes</summary>
                    <div className="risk-action-details-content">
                      {action.instructions && <div><strong>Instruções</strong><p>{action.instructions}</p></div>}
                      {isResponsible && assessment?.context && <div><strong>Contexto do risco</strong><p>{assessment.context}</p></div>}
                      {action.successCriteria && <div><strong>Critério de eficácia</strong><p>{action.successCriteria}</p></div>}
                      {action.implementationRecord && <div>
                        <strong>Execução · {formatDate(action.implementationRecord.completedAt)}</strong>
                        <p>{action.implementationRecord.description}{action.implementationRecord.url && <> · <a href={action.implementationRecord.url} target="_blank" rel="noreferrer" className="underline">Ver registro</a></>}</p>
                      </div>}
                      {action.reviewOutcome && <div>
                        <strong>Resultado do ciclo</strong>
                        <p>{action.reviewOutcome.baselineScore ?? '—'} para {action.reviewOutcome.measurementScore ?? '—'} (variação {action.reviewOutcome.delta ?? '—'}). {action.reviewOutcome.ruleApplied || ''} A comparação mostra associação observada, não causalidade.</p>
                      </div>}
                      {action.latestMeasurementNote && <div><strong>Última verificação</strong><p>{action.latestMeasurementNote}</p></div>}
                      {actionReminders.length > 0 && <div><strong>Último aviso</strong><p>{actionReminders[0].type === 'action_reminder' ? 'Lembrete de prazo' : actionReminders[0].type === 'action_thanks' ? 'Acompanhamento concluído' : 'Atribuição enviada'} · {formatDate(actionReminders[0].createdAt)}</p></div>}
                    </div>
                  </details>
                )}

                {!isViewer && (
                  <div className="risk-action-controls">
                    {action.status === 'planned' && (
                      <button type="button" className="btn btn-primary btn-xs" onClick={() => void startAction(action)}>
                        Iniciar medida
                      </button>
                    )}
                    {action.status === 'in_progress' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => {
                          setImplementationId(implementationId === action.id ? null : action.id);
                          setCompletedAt(new Date().toLocaleDateString('sv-SE'));
                          setDescription('');
                          setImplementationUrl('');
                        }}
                      >
                        Registrar execução
                      </button>
                    )}
                    {action.status === 'implemented' && (
                      needsTechnicalReview && !isResponsible
                        ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => onOpenRisk(action.assessmentId)}>Revisar resultado</button>
                        : needsTechnicalReview
                          ? <span className="form-hint">Aguardando revisão de RH/SST.</span>
                          : null
                    )}
                    {action.status === 'ineffective' && !isResponsible && (
                      <button type="button" className="btn btn-secondary btn-xs" onClick={() => onOpenRisk(action.assessmentId)}>
                        Replanejar com RH/SST
                      </button>
                    )}
                  </div>
                )}

                {implementationId === action.id && !isViewer && (
                  <div className="risk-evidence-form">
                    <p className="form-hint">
                      Data e descrição breve registram a implantação. Link de registro existente é opcional; nenhum arquivo é obrigatório.
                    </p>
                    <label className="form-label" htmlFor={`implementation-date-${action.id}`}>
                      Data da execução
                    </label>
                    <input
                      id={`implementation-date-${action.id}`}
                      className="form-input"
                      type="date"
                      value={completedAt}
                      onChange={(e) => setCompletedAt(e.target.value)}
                    />
                    <label className="form-label" htmlFor={`implementation-description-${action.id}`}>
                      O que foi feito?
                    </label>
                    <textarea
                      id={`implementation-description-${action.id}`}
                      className="form-textarea"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ex.: redistribuição de demandas alinhada com a equipe."
                    />
                    <label className="form-label" htmlFor={`implementation-url-${action.id}`}>
                      Link de registro existente (opcional)
                    </label>
                    <input
                      id={`implementation-url-${action.id}`}
                      className="form-input"
                      type="url"
                      value={implementationUrl}
                      onChange={(e) => setImplementationUrl(e.target.value)}
                      placeholder="https://..."
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={saving}
                      onClick={() => void saveImplementation(action)}
                    >
                      {saving ? 'Salvando…' : 'Salvar execução'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
