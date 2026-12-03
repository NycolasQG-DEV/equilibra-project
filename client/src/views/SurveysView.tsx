import React, { useEffect, useRef, useState } from 'react';
import { get, post } from '../core/api';
import { GuidedEmptyState } from '../components/GuidedEmptyState';
import { SurveyDistributionPanel } from '../components/SurveyDistributionPanel';
import type { Survey } from '../../../types';

interface SurveysViewProps {
  surveys: Survey[];
  isLoading?: boolean;
  selectedSurveyId?: string;
  role?: string;
  onBackToList?: () => void;
  onSurveysChanged?: () => Promise<void> | void;
  onCreateNew: () => void;
  onOpenSurvey: (id: string) => void;
  onDeleteSurvey: (id: string) => void;
  onViewResults: (id: string) => void;
}

const cleanSurveyTitle = (title: string, cycle?: string) => {
  let cleaned = (title || '').trim();
  if (cycle && cleaned.toLowerCase().endsWith(` - ${cycle.toLowerCase()}`)) {
    cleaned = cleaned.slice(0, -(cycle.length + 3)).trim();
  }
  return cleaned || title;
};

type DestructiveSurveyAction = 'delete' | 'cancel';

interface SurveyDestructiveDialogProps {
  survey: Survey;
  action: DestructiveSurveyAction;
  secondsLeft: number;
  progress: number;
  onDismiss: () => void;
  onConfirm: () => void;
}

const SurveyDestructiveDialog: React.FC<SurveyDestructiveDialogProps> = ({ survey, action, secondsLeft, progress, onDismiss, onConfirm }) => {
  const cancelling = action === 'cancel';
  return (
    <div className="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="survey-destructive-title">
      <div className="dialog-box max-w-md">
        <div className="dialog-header">
          <h2 id="survey-destructive-title" className="dialog-title color-danger">
            <i className="fa-solid fa-triangle-exclamation mr-2" aria-hidden="true" />
            {cancelling ? 'Cancelar coleta definitivamente' : 'Excluir pesquisa permanentemente'}
          </h2>
        </div>
        <div className="dialog-body">
          {cancelling ? (
            <p className="mb-4">A coleta <strong>{survey.title}</strong> e seus dados vinculados — respostas, resultado, riscos e medidas — serão removidos. Esta ação não poderá ser desfeita.</p>
          ) : (
            <p className="mb-4">Você está prestes a excluir <strong>{survey.title}</strong>. Esta ação não poderá ser desfeita.</p>
          )}
          <div className="card bg-surface-subtle p-3 mb-4 rounded-md">
            <div className="flex items-center justify-between text-xs mb-2">
              <span>Aguarde para confirmar:</span>
              <strong className="badge badge-neutral">{secondsLeft}s</strong>
            </div>
            <div className="delete-survey-progress" role="progressbar" aria-label="Tempo restante para confirmar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="delete-survey-progress-bar" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
        <div className="dialog-footer">
          <button type="button" className="btn btn-secondary" onClick={onDismiss}>Voltar</button>
          <button type="button" className="btn btn-danger" disabled={secondsLeft > 0} onClick={onConfirm}>
            <i className={`fa-solid ${cancelling ? 'fa-ban' : 'fa-trash-can'}`} aria-hidden="true" />
            {cancelling ? 'Cancelar e remover' : 'Confirmar exclusão'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const SurveysView: React.FC<SurveysViewProps> = ({
  surveys,
  isLoading = false,
  selectedSurveyId,
  role,
  onBackToList,
  onSurveysChanged,
  onCreateNew,
  onOpenSurvey,
  onDeleteSurvey,
  onViewResults,
}) => {
  const isViewer = role === 'viewer';
  const [filter, setFilter] = useState<'all' | 'open' | 'closed' | 'draft'>('all');
  const [search, setSearch] = useState('');
  const [surveyToDelete, setSurveyToDelete] = useState<Survey | null>(null);
  const [destructiveAction, setDestructiveAction] = useState<DestructiveSurveyAction>('delete');
  const [deleteSecondsLeft, setDeleteSecondsLeft] = useState(4);
  const [deleteProgress, setDeleteProgress] = useState(0);

  // Estado da tela de detalhe da pesquisa
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailActionBusy, setDetailActionBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailFeedback, setDetailFeedback] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(Date.now());
  const [participation, setParticipation] = useState<{
    invited?: number;
    answered?: number;
    rate?: number;
    link?: string;
    canCloseEarly?: boolean;
    closeEarlyReason?: string | null;
  } | null>(null);

  const selectedSurvey = selectedSurveyId
    ? surveys.find((s) => s.id === selectedSurveyId) || null
    : null;
  const nextDevCycle = selectedSurvey
    ? surveys.find((survey) => survey.devParentSurveyId === selectedSurvey.id && survey.status !== 'closed') || null
    : null;
  const isDevCycleScheduled = Boolean(selectedSurvey?.status === 'draft' && selectedSurvey.devCycleSimulation && selectedSurvey.startsAt);

  useEffect(() => {
    if (!isDevCycleScheduled) return;
    const clock = window.setInterval(() => setClockNow(Date.now()), 1000);
    const refresh = window.setInterval(() => { void onSurveysChanged?.(); }, 5000);
    return () => {
      window.clearInterval(clock);
      window.clearInterval(refresh);
    };
  }, [isDevCycleScheduled, selectedSurvey?.id, onSurveysChanged]);

  useEffect(() => {
    setDetailError(null);
    setDetailFeedback(null);
    setParticipation(null);
    if (!selectedSurvey || selectedSurvey.status !== 'open') return;
    setDetailLoading(true);
    get<any>(`/surveys/${selectedSurvey.id}/participation`)
      .then((data) => {
        if (data) {
          const total = data.total || {};
          setParticipation({
            invited: total.invited ?? data.invited ?? selectedSurvey.invitedCount ?? selectedSurvey.groupSize ?? selectedSurvey.totalMembersCount ?? 0,
            answered: total.responded ?? data.answered ?? selectedSurvey.responseCount ?? 0,
            rate: total.rate ?? data.rate ?? 0,
            link: data.link,
            canCloseEarly: data.canCloseEarly,
            closeEarlyReason: data.closeEarlyReason || null,
          });
        }
      })
      .catch(() => {})
      .finally(() => setDetailLoading(false));
  }, [selectedSurvey?.id, selectedSurvey?.status]);

  const handleOpenCollection = async (survey: Survey) => {
    try {
      setDetailActionBusy(true);
      setDetailError(null);
      await post(`/surveys/${survey.id}/open`, {});
      setDetailFeedback('Coleta aberta com sucesso! Os convites foram gerados.');
      if (onSurveysChanged) await onSurveysChanged();
    } catch (err: any) {
      setDetailError(err?.message || 'Não foi possível abrir a coleta.');
    } finally {
      setDetailActionBusy(false);
    }
  };

  const handleDispatchEmail = async (survey: Survey) => {
    try {
      setDetailActionBusy(true);
      setDetailError(null);
      const res = await post<{ message?: string }>(`/surveys/${survey.id}/dispatch-email`, {});
      setDetailFeedback(res?.message || 'Disparo de e-mails concluído.');
    } catch (err: any) {
      setDetailError(err?.message || 'Erro ao disparar e-mails.');
    } finally {
      setDetailActionBusy(false);
    }
  };

  const handleCloseCollection = async (survey: Survey, advanceCycle = false) => {
    try {
      setDetailActionBusy(true);
      setDetailError(null);
      const result = await post<any>(advanceCycle
        ? `/surveys/${survey.id}/dev/advance-cycle`
        : `/surveys/${survey.id}/close`, {});
      setDetailFeedback(advanceCycle
        ? `Ciclo encerrado. O próximo começa em 1 minuto${result?.reportId ? ' e o resultado já foi processado.' : '.'}`
        : result?.result?.length
          ? 'Coleta encerrada. Resultados coletivos publicados.'
          : 'Coleta encerrada. Os resultados foram protegidos pelas regras de privacidade.');
      if (onSurveysChanged) await onSurveysChanged();
      if (advanceCycle && result?.next?.id) onOpenSurvey(result.next.id);
    } catch (err: any) {
      setDetailError(err?.message || 'Não foi possível encerrar a coleta.');
    } finally {
      setDetailActionBusy(false);
    }
  };

  const openDestructiveDialog = (survey: Survey, action: DestructiveSurveyAction) => {
    setDestructiveAction(action);
    setSurveyToDelete(survey);
  };

  const confirmDestructiveAction = () => {
    if (!surveyToDelete) return;
    onDeleteSurvey(surveyToDelete.id);
    setSurveyToDelete(null);
  };

  const containerRef = useRef<HTMLDivElement>(null);

  // Efeito de entrada suave dos cards com Anime.js
  useEffect(() => {
    const anime = (window as any).anime;
    if (anime && containerRef.current) {
      const cards = containerRef.current.querySelectorAll('.survey-card-item');
      if (cards.length > 0) {
        anime({
          targets: cards,
          opacity: [0, 1],
          translateY: [24, 0],
          duration: 520,
          delay: anime.stagger(60),
          easing: 'cubicBezier(0.16, 1, 0.3, 1)',
        });
      }
    }
  }, [filter, search]);

  // Contagem regressiva segura e barra de progresso para exclusão
  useEffect(() => {
    if (!surveyToDelete) {
      setDeleteSecondsLeft(4);
      setDeleteProgress(0);
      return;
    }

    const duration = 4000;
    const start = Date.now();

    const interval = setInterval(() => {
      const elapsed = Date.now() - start;
      const progress = Math.min(100, (elapsed / duration) * 100);
      const remaining = Math.max(0, Math.ceil((duration - elapsed) / 1000));

      setDeleteProgress(progress);
      setDeleteSecondsLeft(remaining);

      if (elapsed >= duration) {
        clearInterval(interval);
      }
    }, 50);

    return () => clearInterval(interval);
  }, [surveyToDelete, destructiveAction]);

  if (isLoading) {
    return (
      <div className="p-8 max-w-7xl mx-auto" role="status" aria-label="Carregando pesquisas" aria-busy="true">
        <div className="skeleton h-10 w-72 mb-2" />
        <div className="skeleton h-5 w-96 mb-8" />
        <div className="skeleton h-10 w-full mb-4 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="skeleton h-44 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const filteredSurveys = surveys.filter((s) => {
    const matchesFilter = filter === 'all' || s.status === filter;
    const matchesSearch =
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.cycle.toLowerCase().includes(search.toLowerCase()) ||
      s.model.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  if (selectedSurvey) {
    const invited = participation?.invited ?? selectedSurvey.invitedCount ?? selectedSurvey.groupSize ?? selectedSurvey.totalMembersCount ?? 0;
    const answered = participation?.answered ?? selectedSurvey.responseCount ?? 0;
    const rate = participation?.rate !== undefined
      ? Math.round(participation.rate * 100)
      : invited > 0 ? Math.round((answered / invited) * 100) : 0;
    const canCloseEarly = participation?.canCloseEarly ?? selectedSurvey.canCloseEarly ?? false;
    const closeEarlyReason = participation?.closeEarlyReason || selectedSurvey.closeEarlyReason || `Disponível ao atingir 70% de participação (${Math.ceil(invited * (selectedSurvey.participationTarget || 0.7))} respostas).`;

    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div>
          {onBackToList && (
            <button
              type="button"
              className="btn btn-ghost btn-xs mb-2"
              style={{ paddingLeft: 0, color: 'var(--color-text-muted)' }}
              onClick={onBackToList}
            >
              <i className="fa-solid fa-arrow-left mr-1.5" aria-hidden="true" /> Voltar para Pesquisas
            </button>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="page-title">{cleanSurveyTitle(selectedSurvey.title, selectedSurvey.cycle)}</h1>
              <p className="page-subtitle">
                {selectedSurvey.cycle} · {selectedSurvey.model}
              </p>
            </div>
            <span className={`badge ${selectedSurvey.status === 'open' ? 'badge-success' : selectedSurvey.status === 'closed' ? 'badge-neutral' : 'badge-warning'}`}>
              {selectedSurvey.status === 'open' ? 'Coleta Ativa' : selectedSurvey.status === 'closed' ? 'Encerrada' : selectedSurvey.devCycleSimulation ? 'Agendada' : 'Rascunho'}
            </span>
          </div>
        </div>

        {detailError && (
          <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
            <span>{detailError}</span>
          </div>
        )}
        {detailFeedback && (
          <div className="alert alert-success text-xs p-3 rounded-lg flex items-center gap-2">
            <i className="fa-solid fa-circle-check" aria-hidden="true" />
            <span>{detailFeedback}</span>
          </div>
        )}
        {isDevCycleScheduled && (
          <div className="rounded-xl border border-primary/20 bg-primary-subtle/30 p-4" role="status" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="badge badge-primary text-[10px]">PRÓXIMO CICLO</span>
                <h2 className="text-sm font-semibold color-text-primary mt-2 mb-1">A coleta começa automaticamente</h2>
                <p className="text-xs color-text-secondary m-0">Mesmo instrumento e grupo do ciclo anterior.</p>
              </div>
              <strong className="text-lg font-semibold text-primary tabular-nums">
                {(() => {
                  const seconds = Math.max(0, Math.ceil((new Date(selectedSurvey!.startsAt!).getTime() - clockNow) / 1000));
                  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
                })()}
              </strong>
            </div>
          </div>
        )}
        <div className="card p-6 bg-surface border border-border space-y-5" data-tour="survey-actions-area">
          {selectedSurvey.status === 'draft' && !isDevCycleScheduled && (
            <>
              <div>
                <h2 className="text-sm font-semibold color-text-primary m-0">Pronta para iniciar</h2>
                <p className="text-xs color-text-secondary mt-1 mb-0">
                  Ao abrir a coleta, os convites individuais anônimos serão gerados para os {invited} colaboradores vinculados aos setores selecionados.
                </p>
              </div>
              {!isViewer && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={detailActionBusy}
                    onClick={() => handleOpenCollection(selectedSurvey)}
                  >
                    <i className="fa-solid fa-play mr-1.5" aria-hidden="true" />
                    {detailActionBusy ? 'Abrindo coleta...' : 'Abrir Coleta & Gerar Convites'}
                  </button>
                </div>
              )}
            </>
          )}

          {selectedSurvey.status === 'open' && (
            isViewer ? (
              <div>
                <h2 className="text-sm font-semibold color-text-primary m-0">Coleta em andamento</h2>
                <p className="text-xs color-text-secondary mt-1 mb-0">
                  Participação atual: {answered} de {invited} respostas ({rate}%). O diagnóstico será publicado após o encerramento.
                </p>
              </div>
            ) : (
              <>
                <SurveyDistributionPanel
                  survey={selectedSurvey}
                  invited={invited}
                  answered={answered}
                  rate={rate}
                  detailLoading={detailLoading}
                  detailActionBusy={detailActionBusy}
                  canCloseEarly={canCloseEarly}
                  closeEarlyReason={closeEarlyReason}
                  onDispatchEmail={() => handleDispatchEmail(selectedSurvey)}
                  onFeedback={(msg) => {
                    setDetailError(null);
                    setDetailFeedback(msg);
                    setTimeout(() => setDetailFeedback((prev) => (prev === msg ? null : prev)), 3000);
                  }}
                  onError={(msg) => setDetailError(msg)}
                />
                <div className="survey-closure-actions">
                  <div>
                    <strong>Encerrar esta coleta</strong>
                    <p>{canCloseEarly ? 'A meta de 70% foi atingida e a amostra pode ser publicada com segurança.' : closeEarlyReason}</p>
                  </div>
                  <div className="survey-closure-buttons">
                    <button type="button" className="btn btn-primary btn-sm" disabled={!canCloseEarly || detailActionBusy} onClick={() => handleCloseCollection(selectedSurvey)}>
                      <i className="fa-solid fa-flag-checkered mr-1.5" aria-hidden="true" />Antecipar fim da coleta
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm color-danger" disabled={detailActionBusy} onClick={() => openDestructiveDialog(selectedSurvey, 'cancel')}>
                      <i className="fa-solid fa-ban mr-1.5" aria-hidden="true" />Cancelar coleta
                    </button>
                  </div>
                </div>
                {import.meta.env.DEV && !isViewer && (
                  <div className="rounded-xl border border-dashed border-primary/30 bg-surface-subtle p-4 space-y-2">
                    <div className="flex items-center gap-2"><span className="badge badge-neutral text-[10px]">DEV</span><strong className="text-xs color-text-primary">Avanço de ciclo</strong></div>
                    <p className="text-xs color-text-secondary m-0">Encerra esta coleta, processa o resultado e agenda outra igual para começar em 1 minuto.</p>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={detailActionBusy} onClick={() => handleCloseCollection(selectedSurvey, true)}>
                      <i className="fa-solid fa-forward-step mr-1.5" aria-hidden="true" />Encerrar e agendar próximo ciclo
                    </button>
                  </div>
                )}
              </>
            )
          )}

          {selectedSurvey.status === 'closed' && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold color-text-primary m-0">Coleta encerrada</h2>
                <p className="text-xs color-text-secondary mt-1 mb-0">
                  Total de {answered} respostas registradas para este ciclo.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onViewResults(selectedSurvey.id)}
              >
                <i className="fa-solid fa-chart-column mr-1.5" aria-hidden="true" /> Ver Diagnóstico →
              </button>
              {import.meta.env.DEV && !isViewer && !nextDevCycle && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={detailActionBusy} onClick={() => handleCloseCollection(selectedSurvey, true)}>
                  <i className="fa-solid fa-forward-step mr-1.5" aria-hidden="true" />Próximo ciclo em 1 min
                </button>
              )}
              {import.meta.env.DEV && nextDevCycle && (
                <p className="text-xs color-text-secondary m-0">Próximo ciclo agendado para {new Date(nextDevCycle.startsAt || '').toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.</p>
              )}
            </div>
          )}
          {selectedSurvey.status === 'draft' && !isViewer && (
            <div className="flex justify-end border-t border-border pt-3">
              <button type="button" className="btn btn-ghost btn-sm color-danger" disabled={detailActionBusy} onClick={() => openDestructiveDialog(selectedSurvey, 'cancel')}>
                <i className="fa-solid fa-ban mr-1.5" aria-hidden="true" />Cancelar coleta
              </button>
            </div>
          )}
        </div>
        {surveyToDelete && <SurveyDestructiveDialog survey={surveyToDelete} action={destructiveAction} secondsLeft={deleteSecondsLeft} progress={deleteProgress} onDismiss={() => setSurveyToDelete(null)} onConfirm={confirmDestructiveAction} />}
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto" ref={containerRef}>
      {/* Cabeçalho da View */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Pesquisas</h1>
          <p className="page-subtitle">
            Crie coletas e acompanhe as respostas da equipe.
          </p>
        </div>
        {!isViewer && (
          <button type="button" data-tour="new-survey" className="btn btn-primary" onClick={onCreateNew}>
            <i className="fa-solid fa-plus mr-1" aria-hidden="true" />
            <span>Nova Pesquisa</span>
          </button>
        )}
      </div>

      {/* Barra de Filtros e Busca */}
      <div className="toolbar">
        <div className="filter-tabs" role="tablist">
          {(['all', 'open', 'closed', 'draft'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={filter === mode}
              className={`filter-tab ${filter === mode ? 'active' : ''}`}
              onClick={() => setFilter(mode)}
            >
              {mode === 'all' && 'Todos os Ciclos'}
              {mode === 'open' && 'Em Andamento'}
              {mode === 'closed' && 'Encerrados'}
              {mode === 'draft' && 'Rascunhos'}
            </button>
          ))}
        </div>

        <div className="toolbar-search">
          <input
            type="text"
            className="input"
            placeholder="Buscar por título, ciclo ou modelo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Grid de Pesquisas */}
      {filteredSurveys.length === 0 ? (
        search ? (
          <div className="card p-10 text-center bg-surface border border-border">
            <i className="fa-solid fa-magnifying-glass text-3xl color-text-muted mb-3" aria-hidden="true" />
            <h3 className="font-semibold text-sm mb-1">Nenhuma pesquisa encontrada</h3>
            <p className="text-xs color-text-secondary m-0">Tente ajustar os termos da sua busca.</p>
          </div>
        ) : (
          <GuidedEmptyState
            icon="fa-clipboard-list"
            title="Inicie seu primeiro ciclo de escuta HSE-IT"
            description="A coleta anônima é a base para mapear fatores de risco psicossocial e alimentar o PGR com segurança."
            hint="Confirme que os setores têm ao menos 5 colaboradores para liberar relatórios segmentados."
            primaryAction={
              isViewer
                ? undefined
                : {
                    label: 'Iniciar Primeira Coleta',
                    icon: 'fa-plus',
                    onClick: onCreateNew,
                  }
            }
          />
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSurveys.map((survey) => (
            <div key={survey.id} className="card p-5 survey-card-item flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className={`badge ${survey.status === 'open' ? 'badge-success' : survey.status === 'closed' ? 'badge-neutral' : 'badge-warning'}`}>
                    {survey.status === 'open' && 'Coleta Ativa'}
                    {survey.status === 'closed' && 'Encerrada'}
                    {survey.status === 'draft' && (survey.devCycleSimulation ? 'Inicia em breve' : 'Agendada / Rascunho')}
                  </span>
                  <span className="text-xs color-text-muted flex items-center gap-1">
                    <i className="fa-solid fa-globe color-primary" aria-hidden="true" />
                    Web Link
                  </span>
                </div>

                <div title={survey.title}>
                  <h3 className="font-semibold text-base mb-1 color-text-primary">
                    {cleanSurveyTitle(survey.title, survey.cycle)}
                  </h3>
                  <p className="table-subtext mb-3 flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1">
                      <i className="fa-regular fa-calendar text-[11px]" aria-hidden="true" />
                      {survey.cycle}
                    </span>
                    {survey.model && survey.model !== survey.title && !survey.title.includes(survey.model) && (
                      <>
                        <span>•</span>
                        <span>{survey.model}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="survey-stats-row">
                  <span className="survey-stat">
                    <i className="fa-solid fa-users survey-stat-icon" aria-hidden="true" />
                    <strong>{survey.responseCount || 0}</strong>
                    <span>/ {survey.invitedCount ?? survey.groupSize ?? survey.totalMembersCount ?? 0} respostas</span>
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t">
                {survey.status === 'closed' ? (
                  <button type="button" className="btn btn-primary btn-sm w-full" onClick={() => onViewResults(survey.id)}>
                    <i className="fa-solid fa-chart-column" aria-hidden="true" /> Ver Diagnóstico
                  </button>
                ) : survey.status === 'open' ? (
                  <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => onOpenSurvey(survey.id)}>
                    <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /> Acompanhar
                  </button>
                ) : (
                  survey.devCycleSimulation ? (
                    <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => onOpenSurvey(survey.id)}>
                      <i className="fa-regular fa-clock" aria-hidden="true" /> Aguardando início automático
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm flex-1" onClick={() => onOpenSurvey(survey.id)}>
                      <i className="fa-solid fa-play" aria-hidden="true" /> {isViewer ? 'Visualizar' : 'Iniciar Coleta'}
                    </button>
                  )
                )}

                {!isViewer && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm color-danger"
                    onClick={() => openDestructiveDialog(survey, 'delete')}
                    title="Excluir Pesquisa"
                  >
                    <i className="fa-solid fa-trash-can" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {surveyToDelete && <SurveyDestructiveDialog survey={surveyToDelete} action={destructiveAction} secondsLeft={deleteSecondsLeft} progress={deleteProgress} onDismiss={() => setSurveyToDelete(null)} onConfirm={confirmDestructiveAction} />}
    </div>
  );
};
