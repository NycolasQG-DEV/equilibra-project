import React, { useEffect, useState } from 'react';
import { get, post } from '../core/api';
import { GuidedEmptyState } from '../components/GuidedEmptyState';

interface FactorMetric {
  key: string;
  label: string;
  // Backend returns `average`; support both for resilience
  average?: number;
  mean?: number;
  favorableRatio?: number;
  unfavorableRatio?: number;
  neutralRatio?: number;
  band?: 'adequado' | 'cuidado' | 'atencao' | 'unclassified';
}

interface ReportItem {
  id: string;
  surveyId: string;
  title: string;
  cycle: string;
  model: string;
  published?: boolean;
  // Backend primary fields
  closedAt?: string;
  responseCount?: number;
  responsesCount?: number;
  invitedCount?: number;
  // Frontend-normalized aliases (may come from either backend naming)
  generatedAt?: string;
  totalInvited?: number;
  totalAnswered?: number;
  participationRate?: number;
  instrument?: {
    id?: string;
    interpretationMode?: string;
    scoring?: { type?: string };
  };
  methodologyDetails?: { interpretationMode?: string };
  factors?: FactorMetric[];
  comparison?: {
    comparable: boolean;
    comparisonBasis?: 'same_invited_people' | 'same_group_scope';
    previousCycle?: string | null;
    reason?: string | null;
    factors?: Array<{
      key: string;
      label: string;
      average: number;
      previous: number;
      delta: number;
      trend?: 'melhorou' | 'piorou' | 'estavel' | 'sem_direcao_definida';
    }> | null;
  };
  groupBreakdown?: Array<{
    groupId: string;
    groupName: string;
    totalInvited: number;
    answeredCount: number;
    participationRate: number;
    isSuppressed: boolean;
    factors?: Record<string, number>;
  }>;
  // Backend returns `insights` array; may also carry `hypotheses`
  insights?: Array<{
    factorKey?: string;
    factorLabel?: string;
    observation?: string;
    hypothesis?: string;
    recommendedInvestigation?: string;
  }>;
  hypotheses?: Array<{
    factorKey: string;
    factorLabel: string;
    observation: string;
    hypothesis: string;
    recommendedInvestigation: string;
  }>;
}

interface RecommendationDecision {
  choice: 'adopt' | 'adjust' | 'dismiss';
  actionText?: string | null;
  actionDescription?: string | null;
  reason?: string | null;
  reasonNote?: string;
  assessmentId?: string | null;
}

interface AutomatedRecommendation {
  factorKey: string;
  factorLabel: string;
  score: number;
  kind: 'operational_signal' | 'comparative_signal';
  basis: string;
  reason: string;
  suggestedAction: string;
  summary?: string;
  actionTitle?: string;
  actionDescription?: string;
  contextMethod?: 'ai' | 'ai-general' | 'rules' | 'base';
  contextNote?: string | null;
  decision: RecommendationDecision | null;
  assessmentId: string | null;
}

interface ResultsViewProps {
  initialReportId?: string | null;
  selectedReportId?: string | null;
  role?: string;
  onNavigateToSurveys?: () => void;
  onOpenRisk?: (assessmentId?: string, reportId?: string, factorKey?: string) => void;
}

function getReportParticipationRate(report: ReportItem): number | null {
  const answered = report.responseCount ?? report.responsesCount ?? report.totalAnswered;
  const invited = report.invitedCount ?? report.totalInvited;
  if (answered != null && invited != null && invited > 0) return answered / invited;
  if (report.participationRate != null && (report.participationRate > 0 || answered === 0)) return report.participationRate;
  return null;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  initialReportId,
  selectedReportId,
  role,
  onNavigateToSurveys,
  onOpenRisk,
}) => {
  const isViewer = role === 'viewer';
  const targetReportId = selectedReportId ?? initialReportId;
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [selectedReport, setSelectedReport] = useState<ReportItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<AutomatedRecommendation[]>([]);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationBusy, setRecommendationBusy] = useState<string | null>(null);
  const [editingRecommendation, setEditingRecommendation] = useState<string | null>(null);
  const [editedAction, setEditedAction] = useState('');
  const [discardingRecommendation, setDiscardingRecommendation] = useState<string | null>(null);
  const [discardReason, setDiscardReason] = useState('');
  const [discardNote, setDiscardNote] = useState('');

  useEffect(() => {
    async function loadReports() {
      try {
        setLoading(true);
        setError(null);
        const data = await get<ReportItem[]>('/reports');
        if (Array.isArray(data)) {
          const availableReports = data.filter((report) => report.published !== false);
          setReports(availableReports);
          if (availableReports.length > 0) {
            const initial = targetReportId ? availableReports.find((r) => r.id === targetReportId || r.surveyId === targetReportId) : availableReports[0];
            setSelectedReport(initial || availableReports[0]);
          } else {
            setSelectedReport(null);
          }
        }
      } catch (err: any) {
        setError(err?.message || 'Erro ao carregar relatórios diagnósticos.');
      } finally {
        setLoading(false);
      }
    }

    loadReports();
  }, [targetReportId]);

  useEffect(() => {
    if (!selectedReport) {
      setRecommendations([]);
      return;
    }
    let cancelled = false;
    setRecommendationLoading(true);
    get<AutomatedRecommendation[]>(`/management/recommendations/${encodeURIComponent(selectedReport.id)}`)
      .then((rows) => { if (!cancelled) setRecommendations(Array.isArray(rows) ? rows : []); })
      .catch((err: any) => { if (!cancelled) setError(err?.message || 'Não foi possível carregar as recomendações deste ciclo.'); })
      .finally(() => { if (!cancelled) setRecommendationLoading(false); });
    return () => { cancelled = true; };
  }, [selectedReport?.id]);

  const decideRecommendation = async (recommendation: AutomatedRecommendation, choice: 'adopt' | 'adjust' | 'dismiss') => {
    if (!selectedReport || isViewer) return;
    try {
      setError(null);
      setRecommendationBusy(recommendation.factorKey);
      const body = choice === 'adjust'
        ? { choice, actionText: editedAction, actionTitle: editedAction, actionDescription: recommendation.actionDescription, recommendationContext: recommendation.summary || recommendation.reason }
        : choice === 'dismiss'
          ? { choice, reason: discardReason, reasonNote: discardNote }
          : { choice, actionText: recommendation.actionTitle || recommendation.suggestedAction, actionTitle: recommendation.actionTitle || recommendation.suggestedAction, actionDescription: recommendation.actionDescription, recommendationContext: recommendation.summary || recommendation.reason };
      const result = await post<{ decision: RecommendationDecision; assessment?: { id: string } | null }>(
        `/management/recommendations/${encodeURIComponent(selectedReport.id)}/${encodeURIComponent(recommendation.factorKey)}/decision`,
        body,
      );
      setRecommendations((previous) => previous.map((item) => item.factorKey === recommendation.factorKey
        ? { ...item, decision: result.decision, assessmentId: result.assessment?.id || result.decision.assessmentId || null }
        : item));
      setEditingRecommendation(null);
      setDiscardingRecommendation(null);
      setEditedAction('');
      setDiscardReason('');
      setDiscardNote('');
    } catch (err: any) {
      setError(err?.message || 'Não foi possível salvar esta decisão.');
    } finally {
      setRecommendationBusy(null);
    }
  };

  const handleExport = (format: 'pdf' | 'xlsx') => {
    if (!selectedReport) return;
    const url = `/api/reports/${selectedReport.id}/export?format=${format}`;
    window.open(url, '_blank');
  };

  if (loading) {
    return (
      <div className="p-8 max-w-7xl mx-auto space-y-4">
        <div className="skeleton h-8 w-64" />
        <div className="skeleton h-48 rounded-xl" />
        <div className="skeleton h-64 rounded-xl" />
      </div>
    );
  }

  const descriptiveOnly = Boolean(selectedReport && (
    selectedReport.instrument?.interpretationMode === 'descriptive-only'
    || selectedReport.methodologyDetails?.interpretationMode === 'descriptive-only'
    || selectedReport.instrument?.scoring?.type === 'hse-subscales-v1'
    || selectedReport.instrument?.id === 'hse-indicator-pt'
  ));
  const comparisonFactors = selectedReport?.comparison?.factors || [];
  const comparisonCounts = comparisonFactors.reduce((counts, factor) => {
    const trend = factor.trend || (Math.abs(factor.delta) <= 0.1 ? 'estavel' : factor.delta > 0 ? 'melhorou' : 'piorou');
    if (trend === 'melhorou') counts.improved += 1;
    else if (trend === 'piorou') counts.worsened += 1;
    else if (trend === 'estavel') counts.stable += 1;
    return counts;
  }, { improved: 0, worsened: 0, stable: 0 });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="page-header">
        <div>
          {targetReportId && onNavigateToSurveys && (
            <button
              type="button"
              className="btn btn-ghost btn-xs mb-1.5"
              style={{ paddingLeft: 0, color: 'var(--color-text-muted)' }}
              onClick={onNavigateToSurveys}
            >
              <i className="fa-solid fa-arrow-left mr-1.5" aria-hidden="true" /> Voltar para Pesquisas
            </button>
          )}
          <h1 className="page-title">Resultados</h1>
          <p className="page-subtitle">
            Relatórios consolidados por ciclo e setor.
          </p>
        </div>

        {selectedReport && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleExport('xlsx')}
            >
              <i className="fa-regular fa-file-excel mr-1 text-success" aria-hidden="true" /> Planilha Excel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handleExport('pdf')}
            >
              <i className="fa-regular fa-file-pdf mr-1" aria-hidden="true" /> Dossiê PDF
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}


      {reports.length === 0 ? (
        <GuidedEmptyState
          icon="fa-chart-pie"
          title="Nenhum diagnóstico consolidado ainda"
          description="Os resultados aparecem aqui depois que uma coleta elegível é encerrada."
          hint="Acesse Pesquisas, abra um ciclo e encerre a coleta quando atingir o mínimo de privacidade."
          primaryAction={
            onNavigateToSurveys
              ? { label: 'Ir para Pesquisas', icon: 'fa-clipboard-list', onClick: onNavigateToSurveys }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Seletor Lateral de Ciclos */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider color-text-muted">Ciclos Consolidados</h3>
            <div className="space-y-2">
              {reports.map((report) => (
                <div
                  key={report.id}
                  className={`card p-3 cursor-pointer border transition-all ${
                    selectedReport?.id === report.id
                      ? 'border-primary bg-primary-subtle/10 ring-2 ring-primary/20'
                      : 'border-border hover:border-primary-light'
                  }`}
                  onClick={() => setSelectedReport(report)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedReport(report);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selectedReport?.id === report.id}
                >
                  <div className="font-semibold text-xs text-primary mb-1">{report.title}</div>
                  <div className="text-[11px] color-text-muted">{report.cycle}</div>
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="badge badge-neutral text-[10px]">
                      {report.responseCount ?? report.responsesCount ?? report.totalAnswered ?? '—'} respostas
                    </span>
                    <span className="font-semibold">
                      {getReportParticipationRate(report) == null
                        ? 'Adesão não registrada'
                        : `${(getReportParticipationRate(report)! * 100).toFixed(0)}% adesão`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Área de Detalhes do Diagnóstico */}
          {selectedReport && (
            <div className="lg:col-span-3 space-y-6">
              {/* Painel de Metadados e Sigilo Amostral */}
              <div className="card p-5 bg-surface border border-border">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4 pb-3 border-b border-border">
                  <div>
                    <span className="badge badge-primary text-xs mb-1">{selectedReport.cycle}</span>
                    <h2 className="section-title">{selectedReport.title}</h2>
                    <p className="section-desc">
                      Modelo: {selectedReport.model} · Consolidado em: {new Date(selectedReport.closedAt || selectedReport.generatedAt || Date.now()).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-center">
                    <div>
                      <span className="text-xs color-text-muted block">Participantes</span>
                      <strong className="text-xl font-bold">{selectedReport.responseCount ?? selectedReport.responsesCount ?? selectedReport.totalAnswered ?? '—'}</strong>
                      <span className="text-[10px] color-text-muted block">de {selectedReport.invitedCount ?? selectedReport.totalInvited ?? '—'} convidados</span>
                    </div>
                    <div className="border-l border-border pl-4">
                      <span className="text-xs color-text-muted block">Taxa de Adesão</span>
                      <strong className="text-xl font-bold text-primary">
                        {getReportParticipationRate(selectedReport) == null
                          ? '—'
                          : `${(getReportParticipationRate(selectedReport)! * 100).toFixed(0)}%`}
                      </strong>
                      <span className="text-[10px] color-text-muted block">
                        {getReportParticipationRate(selectedReport) == null ? 'sem denominador disponível' : 'amostra global'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <section className="card p-5 bg-surface border border-border cycle-evolution-card" aria-labelledby="cycle-evolution-title">
                <div className="cycle-evolution-heading">
                  <div>
                    <h3 id="cycle-evolution-title" className="section-title mb-1 flex items-center gap-2">
                      <i className="fa-solid fa-arrow-trend-up text-primary" aria-hidden="true" />
                      Evolução do ciclo
                    </h3>
                    <p className="text-xs color-text-secondary m-0">
                      {selectedReport.comparison?.comparable
                        ? `Comparado a ${selectedReport.comparison.previousCycle || 'um ciclo anterior compatível'}`
                        : 'A comparação aparece quando houver ciclo anterior compatível.'}
                    </p>
                  </div>
                  {selectedReport.comparison?.comparable && (
                    <span className="badge badge-neutral cycle-evolution-basis">
                      {selectedReport.comparison.comparisonBasis === 'same_group_scope' ? 'Mesmo grupo' : 'Mesmo público convidado'}
                    </span>
                  )}
                </div>

                {selectedReport.comparison?.comparable ? (
                  <>
                    <div className="cycle-evolution-summary" aria-label="Resumo das variações">
                      <div className="cycle-evolution-stat cycle-evolution-stat--better"><strong>{comparisonCounts.improved}</strong><span>Melhoraram</span></div>
                      <div className="cycle-evolution-stat cycle-evolution-stat--worse"><strong>{comparisonCounts.worsened}</strong><span>Pioraram</span></div>
                      <div className="cycle-evolution-stat"><strong>{comparisonCounts.stable}</strong><span>Sem mudança</span></div>
                    </div>
                    <div className="cycle-evolution-list">
                      {comparisonFactors.map((factor) => {
                        const trend = factor.trend || (Math.abs(factor.delta) <= 0.1 ? 'estavel' : factor.delta > 0 ? 'melhorou' : 'piorou');
                        const label = trend === 'melhorou' ? 'Melhorou' : trend === 'piorou' ? 'Piorou' : trend === 'estavel' ? 'Sem mudança' : 'Variação';
                        const tone = trend === 'melhorou' ? 'better' : trend === 'piorou' ? 'worse' : 'neutral';
                        return (
                          <div key={factor.key} className="cycle-evolution-row">
                            <span className="cycle-evolution-factor">{factor.label}</span>
                            <span className="cycle-evolution-values">{factor.previous.toFixed(2)} <i className="fa-solid fa-arrow-right" aria-hidden="true" /> {factor.average.toFixed(2)}</span>
                            <span className={`cycle-evolution-change cycle-evolution-change--${tone}`}>{label} · {factor.delta > 0 ? '+' : ''}{factor.delta.toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[11px] color-text-muted mt-3 mb-0">
                      {descriptiveOnly
                        ? 'Variação descritiva das médias. Não classifica risco nem comprova efeito de uma medida.'
                        : 'Variação coletiva observada. A comparação não prova que uma medida causou a mudança.'}
                    </p>
                  </>
                ) : (
                  <p className="text-sm color-text-secondary mt-4 mb-0">
                    {selectedReport.comparison?.reason || 'Ainda não há ciclos comparáveis para este resultado.'}
                  </p>
                )}
              </section>

              {/* Fatores Avaliados & Escores Médios */}
              <div className="card p-5 bg-surface border border-border">
                <h3 className="section-title mb-3 flex items-center gap-2">
                  <i className="fa-solid fa-chart-column text-primary" aria-hidden="true" />
                  Escores por Fator Psicossocial
                </h3>
                <p className="text-xs color-text-secondary mb-4">
                  {descriptiveOnly
                    ? 'Médias descritivas de 1,00 a 5,00. Este instrumento não tem pontos de corte validados para classificar risco ou proteção.'
                    : 'Escala de 1,00 a 5,00. As faixas são referências operacionais para apoiar a investigação técnica, não diagnósticos.'}
                </p>

                {selectedReport.factors && selectedReport.factors.length > 0 ? (
                  <div className="space-y-3">
                    {selectedReport.factors.map((factor) => {
                      const mean = factor.average ?? factor.mean ?? 0;
                      const percentage = Math.min(100, Math.max(0, ((mean - 1) / 4) * 100));
                      const isAttention = !descriptiveOnly && mean < 2.8;
                      const isFavorable = !descriptiveOnly && mean >= 3.6;

                      return (
                        <div key={factor.key} className="p-3 bg-surface-subtle rounded-lg space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-primary">{factor.label}</span>
                            <div className="flex items-center gap-2">
                              <span className={`badge ${isAttention ? 'badge-danger' : isFavorable ? 'badge-success' : 'badge-neutral'} text-[10px]`}>
                                {descriptiveOnly ? 'Média descritiva' : isAttention ? 'Ponto de Atenção' : isFavorable ? 'Fator Protetivo' : 'Faixa Moderada'}
                              </span>
                              <strong className="text-sm font-bold">{mean.toFixed(2)}</strong>
                            </div>
                          </div>
                          <div className="score-progress-track" role="progressbar" aria-label={`Média de ${factor.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
                            <div
                              className={`score-progress-bar ${isAttention ? 'bar-attention' : isFavorable ? 'bar-favorable' : 'bar-moderate'}`}
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs color-text-secondary">Nenhum fator individual compilado neste relatório.</p>
                )}
              </div>

              {/* Recomendações geradas automaticamente */}
              <div className="card p-5 bg-surface border border-border">
                <h3 className="section-title mb-2 flex items-center gap-2">
                  <i className="fa-solid fa-lightbulb text-primary" aria-hidden="true" />
                  Recomendações do ciclo
                </h3>
                <p className="text-xs color-text-secondary mb-4">
                  {descriptiveOnly
                    ? 'A plataforma compara os fatores deste ciclo e sugere pontos de conversa. Sinais descritivos não são classificação de risco.'
                    : 'A plataforma destaca fatores e sugere medidas. RH/SST pode adotar, ajustar ou descartar cada proposta.'}
                </p>
                {recommendationLoading ? (
                  <div className="skeleton-list"><div className="skeleton skeleton-row" /><div className="skeleton skeleton-row" /></div>
                ) : recommendations.length === 0 ? (
                  <p className="text-sm color-text-secondary">Nenhum fator gerou recomendação automática neste ciclo.</p>
                ) : (
                  <div className="cycle-recommendations">
                    {recommendations.map((recommendation) => {
                      const decision = recommendation.decision;
                      const isDiscarded = decision?.choice === 'dismiss';
                      const isAdopted = decision?.choice === 'adopt' || decision?.choice === 'adjust';
                      const isAlreadyInAssessment = Boolean(recommendation.assessmentId) && !decision;
                      const finalAction = decision?.actionText || recommendation.actionTitle || recommendation.suggestedAction;
                      const finalDescription = decision?.actionDescription || recommendation.actionDescription || finalAction;
                      const reasons: Record<string, string> = {
                        already_addressed: 'Já foi tratada',
                        not_applicable: 'Não se aplica a este grupo',
                        duplicate: 'Recomendação repetida',
                        no_measure_needed: 'Analisada; sem medida necessária',
                        other: decision?.reasonNote || 'Outro motivo',
                      };
                      return (
                        <article key={recommendation.factorKey} className="cycle-recommendation">
                          <div className="cycle-recommendation-heading">
                            <div><strong>{recommendation.factorLabel}</strong></div>
                            <span className={`badge ${isDiscarded ? 'badge-neutral' : isAdopted || isAlreadyInAssessment ? 'badge-success' : 'badge-primary'}`}>
                              {isDiscarded ? 'Descartada' : isAdopted ? 'Encaminhada' : isAlreadyInAssessment ? 'Em avaliação' : 'Sugestão'}
                            </span>
                          </div>
                          {!isDiscarded && <div className="cycle-recommendation-action"><span>Próximo passo</span><strong>{finalAction}</strong><p>{finalDescription}</p></div>}
                          <details className="cycle-recommendation-method"><summary>Como chegamos a esta sugestão</summary><p>{recommendation.summary || recommendation.reason}</p><small>{recommendation.basis}{recommendation.contextNote ? ` · ${recommendation.contextNote}` : ''}</small></details>
                          {isDiscarded && <p className="cycle-recommendation-discard">Motivo: {reasons[decision?.reason || ''] || 'Descartada pela equipe'}.</p>}
                          {(isAdopted || isAlreadyInAssessment) && recommendation.assessmentId && (
                            <button type="button" className="btn btn-secondary btn-xs mt-2" onClick={() => onOpenRisk?.(recommendation.assessmentId || undefined)}>
                              Abrir avaliação técnica <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" />
                            </button>
                          )}
                          {!isViewer && !decision && (
                            <div className="cycle-recommendation-controls">
                              {editingRecommendation === recommendation.factorKey ? (
                                <div className="cycle-recommendation-editor">
                                  <label className="form-label" htmlFor={`recommendation-edit-${recommendation.factorKey}`}>Ajuste a medida</label>
                                  <textarea id={`recommendation-edit-${recommendation.factorKey}`} className="form-textarea" rows={3} maxLength={1000} value={editedAction} onChange={(event) => setEditedAction(event.target.value)} />
                                  <div className="flex gap-2 flex-wrap"><button type="button" className="btn btn-primary btn-xs" disabled={recommendationBusy === recommendation.factorKey} onClick={() => void decideRecommendation(recommendation, 'adjust')}>{recommendationBusy === recommendation.factorKey ? 'Salvando…' : 'Salvar ajuste'}</button><button type="button" className="btn btn-ghost btn-xs" onClick={() => { setEditingRecommendation(null); setEditedAction(''); }}>Cancelar</button></div>
                                </div>
                              ) : discardingRecommendation === recommendation.factorKey ? (
                                <div className="cycle-recommendation-editor">
                                  <label className="form-label" htmlFor={`recommendation-reason-${recommendation.factorKey}`}>Por que descartar?</label>
                                  <select id={`recommendation-reason-${recommendation.factorKey}`} className="form-select" value={discardReason} onChange={(event) => setDiscardReason(event.target.value)}>
                                    <option value="">Selecione um motivo</option>
                                    <option value="already_addressed">Já foi tratada</option><option value="not_applicable">Não se aplica a este grupo</option><option value="duplicate">Recomendação repetida</option><option value="no_measure_needed">Analisada; sem medida necessária</option><option value="other">Outro motivo</option>
                                  </select>
                                  {discardReason === 'other' && <textarea className="form-textarea" rows={2} maxLength={300} value={discardNote} onChange={(event) => setDiscardNote(event.target.value)} placeholder="Explique brevemente" aria-label="Explique o motivo do descarte" />}
                                  <div className="flex gap-2 flex-wrap"><button type="button" className="btn btn-secondary btn-xs" disabled={!discardReason || (discardReason === 'other' && !discardNote.trim()) || recommendationBusy === recommendation.factorKey} onClick={() => void decideRecommendation(recommendation, 'dismiss')}>{recommendationBusy === recommendation.factorKey ? 'Salvando…' : 'Confirmar descarte'}</button><button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDiscardingRecommendation(null); setDiscardReason(''); setDiscardNote(''); }}>Cancelar</button></div>
                                </div>
                              ) : (
                                <div className="flex gap-2 flex-wrap">
                                  <button type="button" className="btn btn-primary btn-xs" disabled={recommendationBusy === recommendation.factorKey} onClick={() => void decideRecommendation(recommendation, 'adopt')}>Adotar sugestão</button>
                                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => { setEditingRecommendation(recommendation.factorKey); setEditedAction(recommendation.actionTitle || recommendation.suggestedAction); }}>Ajustar</button>
                                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDiscardingRecommendation(recommendation.factorKey); setDiscardReason(''); setDiscardNote(''); }}>Descartar</button>
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
