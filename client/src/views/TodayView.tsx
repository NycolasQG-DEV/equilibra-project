import React, { useEffect, useState } from 'react';
import { get } from '../core/api';
import type { Survey, Action5W2H, RiskAssessment } from '../../../types';

interface TodayKPIs {
  openSurveys?: Survey[];
  population?: {
    membersCount: number;
    groupsCount: number;
  };
  charts?: {
    participationTrend?: Array<{ cycle: string; rate: number }>;
    factorRanking?: Array<{ label: string; average: number }>;
  };
}

interface TodayData {
  greeting?: string;
  dateFormatted?: string;
  kpis?: TodayKPIs;
  queue?: Array<{
    id: string;
    type: string;
    title: string;
    subtitle?: string;
    urgency: 'high' | 'medium' | 'low';
    actionUrl?: string;
  }>;
}

interface TodayViewProps {
  user: { name: string; email: string; companyName: string; role?: string } | null;
  onNavigate: (route: string) => void;
  onOpenRisk?: (assessmentId?: string) => void;
  onOpenNewSurvey: () => void;
  onOpenNewAction: () => void;
}

const cleanSurveyTitle = (title: string, cycle?: string) => {
  let cleaned = (title || '').trim();
  if (cycle) {
    const escapedCycle = cycle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`\\s*[-–—]\\s*${escapedCycle}$`, 'i'), '').trim();
  }
  // Remove também repetições genéricas como "- Ciclo ..." se já especificado
  return cleaned || title;
};

export const TodayView: React.FC<TodayViewProps> = ({
  user,
  onNavigate,
  onOpenRisk,
  onOpenNewSurvey,
  onOpenNewAction,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [actions, setActions] = useState<Array<Action5W2H & { owner?: string; ownerActive?: boolean; assessmentId?: string; hierarchy?: string; description?: string }>>([]);
  const [assessments, setAssessments] = useState<RiskAssessment[]>([]);
  const [membersCount, setMembersCount] = useState(0);
  const [groupsCount, setGroupsCount] = useState(1);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const isActionResponsible = user?.role === 'action_responsible';
  const isViewer = user?.role === 'viewer';

  const firstName = user?.name
    ? (/^(dr|dra|sr|sra)\.?$/i.test(user.name.trim().split(' ')[0])
      ? user.name.trim().split(' ').slice(0, 2).join(' ')
      : user.name.trim().split(' ')[0])
    : 'Gestor';
  const hour = new Date().getHours();
  const timeGreeting = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const dateFormatted = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  useEffect(() => {
    async function loadToday() {
      try {
        setLoading(true);
        setError(null);

        if (isActionResponsible) {
          const ws = await get<{ actions?: any[]; assessments?: RiskAssessment[] }>('/management/workspace');
          setActions(Array.isArray(ws?.actions) ? ws.actions : []);
          setAssessments(Array.isArray(ws?.assessments) ? ws.assessments : []);
          return;
        }

        const [surveysRes, workspaceRes, membersRes, groupsRes] = await Promise.allSettled([
          get<Survey[]>('/surveys'),
          get<{ actions?: any[]; assessments?: RiskAssessment[] }>('/management/workspace'),
          get<any[]>('/members'),
          get<any[]>('/groups'),
        ]);

        if (surveysRes.status === 'fulfilled' && Array.isArray(surveysRes.value)) {
          setSurveys(surveysRes.value.filter((s) => s.status === 'open'));
        }

        if (workspaceRes.status === 'fulfilled') {
          if (Array.isArray(workspaceRes.value?.actions)) setActions(workspaceRes.value.actions);
          if (Array.isArray(workspaceRes.value?.assessments)) setAssessments(workspaceRes.value.assessments);
        }

        if (membersRes.status === 'fulfilled' && Array.isArray(membersRes.value)) {
          setMembersCount(membersRes.value.length);
        }

        if (groupsRes.status === 'fulfilled' && Array.isArray(groupsRes.value)) {
          setGroupsCount(Math.max(1, groupsRes.value.length));
        }
      } catch (err: any) {
        setError(err?.message || 'Não foi possível carregar os dados do painel.');
      } finally {
        setLoading(false);
      }
    }

    loadToday();
  }, [isActionResponsible]);

  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const activeActions = actions.filter((a) => ['planned', 'in_progress', 'implemented'].includes(a.status));
  const overdueActions = actions.filter(
    (a) => ['planned', 'in_progress'].includes(a.status) && a.dueDate && a.dueDate < todayStr
  );
  const reviewDueActions = actions.filter(
    (a) => a.status === 'implemented' && a.reviewDate && a.reviewDate <= todayStr
  );
  const onTrackActionsCount = Math.max(0, activeActions.length - overdueActions.length - reviewDueActions.length);

  const totalResponses = surveys.reduce((acc, s) => acc + (s.responseCount || 0), 0);
  const totalInvited = surveys.reduce((acc, s) => acc + (s.totalMembersCount || 0), 0);
  const aggregateRate = totalInvited > 0 ? (totalResponses / totalInvited) * 100 : 0;

  const noResponseSurveys = surveys.filter((s) => !s.responseCount || s.responseCount === 0);

  const handleCopyLink = async (surveyId: string) => {
    let url = `${window.location.origin}/responder/${surveyId}`;
    try {
      const dist = await get<{ sharedLink?: string | null }>(`/surveys/${surveyId}/distribution-links`);
      if (dist?.sharedLink) url = dist.sharedLink;
    } catch {
      // Mantém link coletivo padrão se endpoint não responder
    }
    navigator.clipboard.writeText(url).then(() => {
      setCopyFeedback(surveyId);
      setTimeout(() => setCopyFeedback(null), 3000);
    });
  };

  const pendingAssessments = assessments.filter(
    (a) =>
      a.status === 'investigating' ||
      (a.status === 'evaluated' && !actions.some((act) => act.assessmentId === a.id && !['cancelled'].includes(act.status))),
  );
  const prioritizedActions = [...activeActions].sort((a, b) => {
    const aOver = a.dueDate && a.dueDate < todayStr && ['planned', 'in_progress'].includes(a.status) ? 0 : 1;
    const bOver = b.dueDate && b.dueDate < todayStr && ['planned', 'in_progress'].includes(b.status) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
  });

  if (loading) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="skeleton h-10 w-64 mb-4" />
        <div className="skeleton h-6 w-96 mb-8" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <div className="skeleton h-32 rounded-xl" />
          <div className="skeleton h-32 rounded-xl" />
          <div className="skeleton h-32 rounded-xl" />
        </div>
        <div className="skeleton h-64 rounded-xl" />
      </div>
    );
  }

  if (isActionResponsible) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-border">
          <div>
            <h1 className="page-title">{timeGreeting}, {firstName}</h1>
            <p className="page-subtitle">{dateFormatted} · Suas medidas preventivas atribuídas</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('acoes')}>
            <i className="fa-solid fa-list-check mr-1.5" aria-hidden="true" /> Abrir minhas medidas
          </button>
        </div>

        <div className="card bg-surface overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between bg-surface-subtle">
            <h2 className="text-sm font-semibold m-0">Pendências sob sua responsabilidade ({prioritizedActions.length})</h2>
          </div>
          <div className="p-4">
            {prioritizedActions.length === 0 ? (
              <p className="text-xs color-text-muted m-0">Nenhuma medida pendente atribuída a você no momento.</p>
            ) : (
              <div className="divide-y divide-border">
                {prioritizedActions.map((action) => {
                  const isOverdue = action.dueDate && action.dueDate < todayStr && ['planned', 'in_progress'].includes(action.status);
                  const linkedRisk = assessments.find((a) => a.id === action.assessmentId);
                  return (
                    <div key={action.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`badge ${isOverdue ? 'badge-danger' : 'badge-neutral'} text-[11px]`}>
                            {isOverdue ? 'Prazo vencido' : action.status === 'in_progress' ? 'Em execução' : action.status === 'implemented' ? 'Implantada' : 'Planejada'}
                          </span>
                          <strong className="text-sm">{action.title}</strong>
                        </div>
                        <div className="text-xs color-text-muted flex flex-wrap gap-3">
                          {linkedRisk && <span>Risco: {linkedRisk.title}</span>}
                          {action.dueDate && <span>Prazo: {new Date(`${action.dueDate}T12:00:00`).toLocaleDateString('pt-BR')}</span>}
                        </div>
                      </div>
                      <button type="button" className="btn btn-secondary btn-xs" onClick={() => onNavigate('acoes')}>
                        Executar / Atualizar
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* 1. Header de Boas-Vindas */}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <h1 className="page-title">
            {timeGreeting}, {firstName}
          </h1>
          <p className="page-subtitle">
            {dateFormatted} · Pesquisas, resultados e medidas que precisam de atenção
          </p>
        </div>
        {user?.role !== 'viewer' && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenNewAction}
            >
              <i className="fa-solid fa-shield-halved mr-1" aria-hidden="true" /> Ver riscos
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onOpenNewSurvey}
            >
              <i className="fa-solid fa-clipboard-list mr-1" aria-hidden="true" /> Criar pesquisa
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="alert alert-danger flex items-center justify-between">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => window.location.reload()}>
            Tentar novamente
          </button>
        </div>
      )}

      {/* 2. Faixa Situacional de Status Operacional */}
      {overdueActions.length > 0 ? (
        <div className="card-warning-edge p-3 rounded-lg flex items-center gap-3 bg-surface border border-warning">
          <i className="fa-solid fa-clock text-warning text-lg" aria-hidden="true" />
          <div className="text-sm">
            <strong className="font-semibold text-warning">Atenção ao cronograma: </strong>
            <span>
              {overdueActions.length} {overdueActions.length === 1 ? 'medida preventiva está atrasada' : 'medidas preventivas estão atrasadas'} no plano de ação.
            </span>
          </div>
        </div>
      ) : noResponseSurveys.length > 0 ? (
        <div className="p-3 rounded-lg flex items-center gap-3 bg-surface border border-primary-light">
          <i className="fa-solid fa-paper-plane text-primary text-lg" aria-hidden="true" />
          <div className="text-sm">
            <strong className="font-semibold text-primary">Pesquisas ativas: </strong>
            <span>
              {noResponseSurveys.length} {noResponseSurveys.length === 1 ? 'ainda não recebeu respostas' : 'ainda não receberam respostas'}. Envie o link para a equipe participar.
            </span>
          </div>
        </div>
      ) : surveys.length > 0 ? (
        <div className="p-3 rounded-lg flex items-center gap-3 bg-surface border border-success">
          <i className="fa-solid fa-circle-check text-success text-lg" aria-hidden="true" />
          <div className="text-sm">
            <strong className="font-semibold text-success">Pesquisas recebendo respostas: </strong>
            <span>Acompanhe a participação de cada equipe na lista de pesquisas.</span>
          </div>
        </div>
      ) : (
        <div className="p-3 rounded-lg flex items-center gap-3 bg-surface border border-border">
          <i className="fa-solid fa-circle-info text-primary text-lg" aria-hidden="true" />
          <div className="text-sm">
            <strong className="font-semibold text-primary">Nenhuma pesquisa aberta: </strong>
            <span>Crie uma pesquisa para ouvir a equipe. Depois, a plataforma organiza resultados e recomendações.</span>
          </div>
        </div>
      )}

      {/* 3. Três Cards de Pulso Operacional */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Pesquisas Abertas */}
        <div className="card p-5 bg-surface flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider color-text-muted">Pesquisas abertas</span>
            <span className="badge badge-primary">{surveys.length} ativas</span>
          </div>
          <div>
            <div className="text-3xl font-bold color-text-primary mb-1">{surveys.length}</div>
            <p className="text-xs color-text-secondary">
              {totalResponses} de {totalInvited} respostas recebidas ({aggregateRate.toFixed(1)}% de adesão global)
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-border flex justify-between items-center text-xs">
              <span className="color-text-muted">Privacidade dos resultados:</span>
              <strong className="font-semibold">mín. 5 respostas por grupo</strong>
          </div>
        </div>

        {/* Card 2: Colaboradores Mapeados */}
        <div className="card p-5 bg-surface flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider color-text-muted">Pessoas cadastradas</span>
            <i className="fa-solid fa-users text-primary-light" aria-hidden="true" />
          </div>
          <div>
            <div className="text-3xl font-bold color-text-primary mb-1">{membersCount}</div>
            <p className="text-xs color-text-secondary">
              Em {groupsCount} {groupsCount === 1 ? 'grupo' : 'grupos'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-border flex justify-between items-center text-xs">
            <button
              type="button"
              className="text-primary hover:underline font-medium"
              onClick={() => onNavigate('organizacao')}
            >
              Ver equipe →
            </button>
          </div>
        </div>

        {/* Card 3: Medidas Preventivas */}
        <div className="card p-5 bg-surface flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider color-text-muted">Medidas preventivas</span>
              <span className="info-hint-icon" title="Alinhado às diretrizes de medidas preventivas (NR-1)">
                <i className="fa-solid fa-circle-info" aria-hidden="true" />
              </span>
            </div>
            <span className={`badge ${overdueActions.length > 0 ? 'badge-danger' : 'badge-success'}`}>
              {overdueActions.length > 0 ? `${overdueActions.length} em atraso` : 'Em dia'}
            </span>
          </div>
          <div>
            <div className="text-3xl font-bold color-text-primary mb-1">{activeActions.length}</div>
            <p className="text-xs color-text-secondary">
              {onTrackActionsCount} no prazo · {overdueActions.length} atrasadas · {reviewDueActions.length} para revisão
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-border flex justify-between items-center text-xs">
            <button
              type="button"
              className="text-primary hover:underline font-medium"
              onClick={() => onNavigate('acoes')}
            >
              Acompanhar medidas →
            </button>
          </div>
        </div>
      </div>

      {/* 4. Layout Principal: Ações & Tarefas em Destaque + Coletas em Andamento */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Seção A: Riscos e Medidas Prioritárias do Ciclo */}
          <div className="card bg-surface overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between bg-surface-subtle">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-list-check color-text-muted" aria-hidden="true" />
                <h2 className="text-sm font-semibold color-text-primary m-0">
                  O que precisa de atenção
                </h2>
                <span className="badge badge-neutral">{pendingAssessments.length + activeActions.length}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigate('riscos')}
                >
                  Ver Riscos
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-xs font-medium"
                  onClick={() => onNavigate('acoes')}
                >
                  Ver medidas →
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {pendingAssessments.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider color-text-muted">
                    Sinais e avaliações que aguardam um próximo passo
                  </div>
                  <div className="divide-y divide-border rounded-lg border border-border px-3">
                    {pendingAssessments.slice(0, 3).map((item) => (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`badge ${item.status === 'investigating' ? 'badge-warning' : 'badge-primary'} text-[10px]`}>
                              {item.status === 'investigating' ? 'Avaliar achado' : 'Sem medida vinculada'}
                            </span>
                            <strong className="text-xs color-text-primary">{item.title}</strong>
                          </div>
                          {item.groupExposed && (
                            <span className="text-[11px] color-text-muted">Grupo: {item.groupExposed}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs whitespace-nowrap"
                          onClick={() => (onOpenRisk ? onOpenRisk(item.id) : onNavigate('riscos'))}
                        >
                          {isViewer ? 'Ver detalhes →' : item.status === 'investigating' ? 'Avaliar →' : 'Criar medida →'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {prioritizedActions.length === 0 && pendingAssessments.length === 0 ? (
                <div className="space-y-3 py-2">
                  <div className="text-xs font-semibold color-text-primary">{surveys.length > 0 ? 'Pesquisas em andamento' : 'Nenhuma pendência agora'}</div>
                  <p className="text-xs color-text-secondary m-0">
                    {surveys.length > 0
                      ? 'Acompanhe as respostas. Quando um resultado estiver disponível, a plataforma destacará sinais e sugerirá próximos passos.'
                      : 'Comece com uma pesquisa. Quando o resultado estiver disponível, a plataforma destacará sinais e sugerirá medidas para você revisar.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!isViewer && surveys.length === 0 ? (
                      <button type="button" className="btn btn-primary btn-xs" onClick={onOpenNewSurvey}>
                        Criar pesquisa
                      </button>
                    ) : surveys.length > 0 ? (
                      <button type="button" className="btn btn-primary btn-xs" onClick={() => onNavigate('pesquisas')}>
                        Acompanhar pesquisas
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : prioritizedActions.length > 0 && (
                <div className="divide-y divide-border">
                  {prioritizedActions.slice(0, 5).map((action) => {
                    const isOverdue = action.dueDate && action.dueDate < todayStr && ['planned', 'in_progress'].includes(action.status);
                    const isReview = action.status === 'implemented' && action.reviewDate && action.reviewDate <= todayStr;
                    const assigneeName = action.owner || action.who || 'Responsável não atribuído';
                    const hierarchyLabel = action.hierarchy || action.controlHierarchy;
                    return (
                      <div key={action.id} className="py-3 flex items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`badge ${isOverdue
                                ? 'badge-danger'
                                : isReview
                                  ? 'badge-warning'
                                  : action.status === 'in_progress'
                                    ? 'badge-primary'
                                    : 'badge-neutral'
                                } text-[11px]`}
                            >
                              {isOverdue
                                ? 'Atrasada'
                                : isReview
                                  ? 'Aguardar / Revisar'
                                  : action.status === 'in_progress'
                                    ? 'Em Execução'
                                    : action.status === 'implemented'
                                      ? 'Implantada'
                                      : 'Planejada'}
                            </span>
                            <span
                              className="font-semibold text-sm hover:text-primary cursor-pointer"
                              onClick={() => (action.assessmentId && onOpenRisk ? onOpenRisk(action.assessmentId) : onNavigate('acoes'))}
                            >
                              {action.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-xs color-text-muted flex-wrap">
                            <span>
                              <i className="fa-solid fa-user-tie mr-1" aria-hidden="true" />
                              {assigneeName}
                              {action.ownerActive === false && ' (conta desativada)'}
                            </span>
                            {action.dueDate && (
                              <span className={isOverdue ? 'color-danger font-medium' : ''}>
                                <i className="fa-regular fa-calendar mr-1" aria-hidden="true" />
                                Prazo: {new Date(`${action.dueDate}T12:00:00`).toLocaleDateString('pt-BR')}
                              </span>
                            )}
                            {hierarchyLabel && (
                              <span className="badge badge-neutral text-[10px]">
                                {hierarchyLabel}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs whitespace-nowrap"
                          onClick={() => (action.assessmentId && onOpenRisk ? onOpenRisk(action.assessmentId) : onNavigate('acoes'))}
                        >
                          {isReview ? 'Acompanhar' : 'Gerenciar'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Seção B: Coletas em Andamento */}
          <div className="card bg-surface overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between bg-surface-subtle">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-clipboard-list text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold color-text-primary m-0">
                  Pesquisas em andamento
                </h2>
                {surveys.length > 0 && (
                  <span className="badge badge-neutral">{surveys.length} ativas</span>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm text-xs font-medium"
                onClick={() => onNavigate('pesquisas')}
              >
                Ver pesquisas →
              </button>
            </div>

            <div className="p-0">
              {surveys.length === 0 ? (
                <div className="home-empty-coletas">
                  <div className="w-14 h-14 rounded-full bg-primary-subtle text-primary text-xl inline-flex items-center justify-center mb-4">
                    <i className="fa-solid fa-clipboard-list" aria-hidden="true" />
                  </div>
                  <h3 className="font-semibold text-base color-text-primary mb-2">
                    Nenhuma pesquisa ativa
                  </h3>
                  <p className="text-xs color-text-secondary max-w-md mx-auto mb-6 leading-relaxed">
                    Inicie uma pesquisa para ouvir a equipe. Os resultados aparecem aqui após o encerramento e a liberação por privacidade.
                  </p>
                  {!isViewer && (
                    <button type="button" className="btn btn-primary btn-sm px-5 py-2.5" onClick={onOpenNewSurvey}>
                      <i className="fa-solid fa-plus mr-1.5" aria-hidden="true" /> Criar pesquisa
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto py-2">
                  <table className="table w-full">
                    <thead>
                      <tr>
                        <th>Pesquisa</th>
                        <th>Setor / Ciclo</th>
                        <th>Prazo</th>
                        <th>Adesão</th>
                        <th className="text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {surveys.map((s) => {
                        const responses = s.responseCount || 0;
                        const total = s.totalMembersCount || 0;
                        const rate = total > 0 ? (responses / total) * 100 : 0;
                        const endsAtDate = s.endsAt ? new Date(s.endsAt) : null;
                        const daysLeft = endsAtDate
                          ? Math.max(0, Math.ceil((endsAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
                          : null;
                        const hasNoResponses = responses === 0;

                        return (
                          <tr key={s.id} className={hasNoResponses ? 'bg-danger-subtle/10' : ''}>
                            <td title={s.title}>
                              <div className="font-semibold text-sm hover:text-primary cursor-pointer" onClick={() => onNavigate('pesquisas')}>
                                {cleanSurveyTitle(s.title, s.cycle)}
                              </div>
                              {hasNoResponses && (
                                <span className="badge badge-danger text-[10px] mt-1">sem respostas</span>
                              )}
                            </td>
                            <td>
                              <span className="badge badge-neutral text-xs">{s.cycle || 'Geral'}</span>
                            </td>
                            <td>
                              <span className={`text-xs ${daysLeft != null && daysLeft <= 5 ? 'color-danger font-bold' : 'color-text-secondary'}`}>
                                <i className="fa-regular fa-clock mr-1" aria-hidden="true" />
                                {daysLeft != null ? `${daysLeft}d restantes` : 'Aberto'}
                              </span>
                            </td>
                            <td>
                              <div className="text-xs font-semibold">{rate.toFixed(0)}%</div>
                              <div className="text-[11px] color-text-muted">
                                ({responses} de {total})
                              </div>
                            </td>
                            <td className="text-right">
                              {hasNoResponses && !isViewer ? (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-xs"
                                  onClick={() => handleCopyLink(s.id)}
                                >
                                  {copyFeedback === s.id ? (
                                    <>
                                      <i className="fa-solid fa-check mr-1" aria-hidden="true" /> Link Copiado!
                                    </>
                                  ) : (
                                    <>
                                      <i className="fa-solid fa-share-nodes mr-1" aria-hidden="true" /> Disparar Convites
                                    </>
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-xs"
                                  onClick={() => onNavigate('pesquisas')}
                                >
                                  Acompanhar
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 5. Barra Lateral Direita: Situação das Coletas + Governança NR-1 */}
        <div className="space-y-6">
          {/* Card: Participação nas Pesquisas */}
          <div className="card p-5 bg-surface border border-border">
            <h3 className="text-xs font-bold uppercase tracking-wider color-text-muted mb-3">
              Participação nas pesquisas
            </h3>
            {noResponseSurveys.length > 0 ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-danger-subtle text-danger text-xs font-medium">
                  <i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true" />
                  {noResponseSurveys.length} {noResponseSurveys.length === 1 ? 'pesquisa não possui nenhuma resposta' : 'pesquisas não possuem nenhuma resposta'}.
                </div>
                <p className="text-xs color-text-secondary">
                  Compartilhe o link por e-mail, planilha ou QR Code. Resultados de grupo exigem pelo menos 5 respostas.
                </p>
                {!isViewer && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm w-full"
                    onClick={() => handleCopyLink(noResponseSurveys[0].id)}
                  >
                    <i className="fa-solid fa-paper-plane mr-1" aria-hidden="true" />
                    {copyFeedback === noResponseSurveys[0].id ? 'Link copiado' : 'Copiar link da pesquisa'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-xs color-text-secondary">
                <div className="flex items-center gap-2 text-success font-semibold">
                  <i className="fa-solid fa-circle-check" aria-hidden="true" />
                  <span>Pesquisas recebendo respostas</span>
                </div>
                <p>
                  A participação de cada pesquisa aparece na lista ao lado.
                </p>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
};
