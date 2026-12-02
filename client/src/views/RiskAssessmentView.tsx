/**
 * RiskAssessmentView — FASE 06 (EQ-009)
 *
 * Motor de Avaliação de Riscos Psicossociais — NR-1
 *
 * Implementa a matriz técnica 5×5 (severidade × probabilidade) para gradação de riscos no âmbito do GRO/PGR (NR-1 subitem 1.5.4.4.2).
 * Mantém separação de camadas:
 *   1ª — Dado observado (pontuação do fator)
 *   2ª — Interpretação descritiva (categoria de risco)
 *   3ª — Hipótese técnica (contexto, medidas existentes)
 *   4ª — Decisão técnica/humana (aprovação explícita do avaliador)
 *
 * Status nunca é auto-atribuído como 'evaluated' — exige ação humana explícita.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { get, post, put } from '../core/api';
import { RiskEvidencePanel } from '../components/RiskEvidencePanel';
import { GuidedEmptyState } from '../components/GuidedEmptyState';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Report {
  id: string;
  surveyId?: string;
  title: string;
  cycle: string;
  published: boolean;
  closedAt?: string;
  result?: Array<{ key: string; label: string; mean: number }>;
}

interface Assessment {
  id: string;
  reportId: string;
  factor: string;
  title: string;
  context: string;
  existingMeasures: string;
  decision: string;
  status: 'investigating' | 'evaluated' | 'controlled' | 'dismissed';
  classification: 'pending' | 'low' | 'medium' | 'high';
  version: number;
  review?: string;
  severity?: number | null;
  probability?: number | null;
  riskScore?: number | null;
  riskLevel?: 'aceitavel' | 'baixo' | 'medio' | 'alto' | 'critico' | null;
  groupExposed?: string;
  hazard?: string;
  consequence?: string;
  recommendedAction?: string | null;
}

interface RiskAction {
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
  successThreshold?: number;
  evaluationMode?: 'automatic_threshold' | 'technical_review';
  priority: 'low' | 'medium' | 'high';
  status: 'planned' | 'in_progress' | 'implemented' | 'effective' | 'ineffective' | 'cancelled';
  version: number;
  hierarchy?: string;
  implementationRecord?: { description: string; completedAt: string; url?: string | null; actor?: string | null } | null;
  review?: string;
  reviewOutcome?: {
    outcome?: string;
    baselineScore?: number | null;
    measurementScore?: number | null;
    delta?: number | null;
    threshold?: number;
    ruleApplied?: string;
    needsTechnicalReview?: boolean;
    efficacyStatus?: string;
    evaluatedAt?: string;
  } | null;
  measurementHistory?: Array<{
    reportId?: string;
    outcome?: string;
    baselineScore?: number | null;
    measurementScore?: number | null;
    delta?: number | null;
    evaluatedAt?: string;
  }>;
  latestMeasurementNote?: string | null;
  evidence?: Array<{ id: string; description: string; url?: string; actor?: string }>;
}

interface RiskAssessmentViewProps {
  selectedRiskId?: string;
  pendingSignalCount?: number;
  onNavigateToActions?: () => void;
  onNavigateToResults?: (reportId?: string) => void;
  onClearSelection?: () => void;
  role?: string;
}

interface TeamAssignee { id: string; name: string; jobTitle?: string; role: string }

// ─── NR-1 Risk Matrix helpers ─────────────────────────────────────────────────

type RiskLevel = 'aceitavel' | 'baixo' | 'medio' | 'alto' | 'critico';

function calcRiskLevel(score: number): RiskLevel {
  if (score <= 4) return 'baixo';
  if (score <= 9) return 'medio';
  if (score <= 15) return 'alto';
  return 'critico';
}

function normalizedLevel(level?: string | null, score = 0): RiskLevel {
  if (level === 'moderado') return 'medio';
  if (level && level in RISK_LEVEL_LABELS) return level as RiskLevel;
  return calcRiskLevel(score);
}

const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  aceitavel: 'Aceitável',
  baixo: 'Baixo',
  medio: 'Médio',
  alto: 'Alto',
  critico: 'Crítico',
};

const RISK_LEVEL_CSS: Record<RiskLevel, string> = {
  aceitavel: 'risk-badge risk-badge--ok',
  baixo: 'risk-badge risk-badge--low',
  medio: 'risk-badge risk-badge--medium',
  alto: 'risk-badge risk-badge--high',
  critico: 'risk-badge risk-badge--critical',
};

const ACTION_STATUS_LABELS: Record<RiskAction['status'], string> = {
  planned: 'Planejada', in_progress: 'Em execução', implemented: 'Implementada',
  effective: 'Eficaz', ineffective: 'Ineficaz', cancelled: 'Cancelada',
};

const FACTOR_LABELS: Record<string, string> = {
  exigencias_cognitivas: 'Exigências Cognitivas',
  ritmo_trabalho: 'Ritmo de Trabalho',
  conflito_papel: 'Conflito de Papel',
  autonomia: 'Autonomia',
  suporte_colegas: 'Suporte dos Colegas',
  suporte_chefia: 'Suporte da Chefia',
  violencia_assedio: 'Violência / Assédio',
  seguranca_emprego: 'Segurança no Emprego',
  equilibrio_vida: 'Equilíbrio Vida-Trabalho',
  carga_fisica: 'Carga Física',
  ambiente_fisico: 'Ambiente Físico',
  psych_safety: 'Segurança Psicológica',
};

function factorLabel(key: string) {
  return FACTOR_LABELS[key] || key;
}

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

// ─── Component ────────────────────────────────────────────────────────────────

interface FormState {
  reportId: string;
  factor: string;
  title: string;
  severity: number | null;
  probability: number | null;
  groupExposed: string;
  hazard: string;
  consequence: string;
  context: string;
  existingMeasures: string;
  decision: string;
  classification: string;
}

const EMPTY_FORM: FormState = {
  reportId: '',
  factor: '',
  title: '',
  severity: null,
  probability: null,
  groupExposed: '',
  hazard: '',
  consequence: '',
  context: '',
  existingMeasures: '',
  decision: '',
  classification: 'pending',
};

export const RiskAssessmentView: React.FC<RiskAssessmentViewProps> = ({
  selectedRiskId,
  pendingSignalCount = 0,
  onNavigateToActions,
  onNavigateToResults,
  onClearSelection,
  role,
}) => {
  const isViewer = role === 'viewer';
  const [reports, setReports] = useState<Report[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [actions, setActions] = useState<RiskAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Assessment | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | 'investigating' | 'evaluated' | 'controlled' | 'dismissed'>('all');
  const [matrixFilter, setMatrixFilter] = useState<{ severity: number; probability: number } | null>(null);
  const [showMatrix, setShowMatrix] = useState(false);
  const [search, setSearch] = useState('');
  const [showActionForm, setShowActionForm] = useState(false);
  const [actionForm, setActionForm] = useState({
    title: '',
    description: '',
    instructions: '',
    ownerUserId: '',
    dueDate: '',
    reviewDate: '',
    successCriteria: '',
    evaluationMode: 'automatic_threshold' as 'automatic_threshold' | 'technical_review',
    priority: 'medium' as 'low' | 'medium' | 'high',
  });
  const [assignees, setAssignees] = useState<TeamAssignee[]>([]);
  const [savingAction, setSavingAction] = useState(false);
  const [evidenceActionId, setEvidenceActionId] = useState<string | null>(null);
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [implementationActionId, setImplementationActionId] = useState<string | null>(null);
  const [implementationNotes, setImplementationNotes] = useState('');
  const [implementationDate, setImplementationDate] = useState(new Date().toLocaleDateString('sv-SE'));
  const [reviewActionId, setReviewActionId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');

  // ─── Load ───────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [ws, rpts, team] = await Promise.all([
        get<{ reports?: Report[]; assessments: Assessment[]; actions?: RiskAction[] }>('/management/workspace'),
        get<Report[]>('/reports').catch(() => []),
        get<TeamAssignee[]>('/management/team/assignees').catch(() => []),
      ]);
      const loadedAssessments = ws.assessments || [];
      setAssessments(loadedAssessments);
      setActions(ws.actions || []);
      setAssignees(Array.isArray(team) ? team : []);
      setReports(Array.isArray(rpts) ? rpts.filter((r) => r.published) : []);
      setSelected((prev) => (prev ? loadedAssessments.find((a) => a.id === prev.id) || null : null));
    } catch {
      // Silencioso
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!selectedRiskId || assessments.length === 0) return;
    if (selectedRiskId.startsWith('novo:')) return;
    const match = assessments.find((a) => a.id === selectedRiskId);
    if (match) setSelected(match);
  }, [selectedRiskId, assessments]);

  useEffect(() => {
    if (!selectedRiskId?.startsWith('novo:') || reports.length === 0) return;
    const [, reportId, factor] = selectedRiskId.split(':');
    const report = reports.find((item) => item.id === reportId);
    if (!report || !factor) return;
    setForm({ ...EMPTY_FORM, reportId: report.id, factor, title: `Investigar ${factorLabel(factor)}` });
    setError(null);
    setShowForm(true);
  }, [selectedRiskId, reports]);

  // ─── Computed risk ──────────────────────────────────────────────────────
  const riskScore = form.severity != null && form.probability != null ? form.severity * form.probability : null;
  const riskLevel = riskScore == null ? null : calcRiskLevel(riskScore);

  // ─── Available factors for selected report ──────────────────────────────
  const selectedReport = reports.find((r) => r.id === form.reportId);
  const availableFactors = selectedReport?.result || [];

  // ─── Form ───────────────────────────────────────────────────────────────
  const setField = (field: keyof FormState, value: string | number) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const dismissNewFinding = () => {
    setShowForm(false);
    if (selectedRiskId?.startsWith('novo:')) onClearSelection?.();
  };

  const handleSubmit = async () => {
    if (!form.reportId) return setError('Selecione um resultado de pesquisa.');
    if (!form.factor) return setError('Selecione o fator de risco.');
    if (!form.title.trim()) return setError('Informe um título para o achado.');

    try {
      setSaving(true);
      await post('/management/assessments', {
        reportId: form.reportId,
        factor: form.factor,
        title: form.title.trim(),
        severity: form.severity,
        probability: form.probability,
        riskScore,
        riskLevel,
        groupExposed: form.groupExposed || null,
        hazard: form.hazard || null,
        consequence: form.consequence || null,
        context: form.context || null,
        existingMeasures: form.existingMeasures || null,
        decision: form.decision || null,
        classification: form.classification,
        status: 'investigating', // Sempre começa como investigating — nunca auto-avaliado
      });
      setShowForm(false);
      setForm(EMPTY_FORM);
      onClearSelection?.();
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível registrar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  // ─── Avaliação humana explícita ──────────────────────────────────────────
  const handleEvaluate = async (assessment: Assessment) => {
    if (assessment.severity == null || assessment.probability == null) {
      return setError('Classifique severidade e probabilidade na matriz antes de concluir.');
    }
    if (!assessment.context || !assessment.decision) {
      return setError('Preencha contexto e decisão técnica antes de concluir a avaliação.');
    }
    try {
      setEvaluating(true);
      await put(`/management/assessments/${assessment.id}`, {
        ...assessment,
        status: 'evaluated',
        version: assessment.version,
      });
      setSelected(null);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Erro ao concluir avaliação.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleSetAssessmentStatus = async (assessment: Assessment, nextStatus: 'evaluated' | 'controlled') => {
    try {
      setEvaluating(true);
      setError(null);
      await put(`/management/assessments/${assessment.id}`, {
        ...assessment,
        status: nextStatus,
        version: assessment.version,
      });
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível atualizar o estado do risco.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleCreateAction = async (assessment: Assessment) => {
    const assigned = assignees.find((person) => person.id === actionForm.ownerUserId);
    if (!actionForm.title.trim() || !assigned || !actionForm.dueDate || !actionForm.reviewDate || !actionForm.successCriteria.trim()) {
      return setError('Preencha título, responsável, prazo, revisão e critério de eficácia.');
    }
    try {
      setSavingAction(true);
      await post('/management/actions', {
        assessmentId: assessment.id,
        title: actionForm.title.trim(),
        description: actionForm.description.trim(),
        instructions: actionForm.instructions.trim(),
        owner: assigned.name,
        ownerUserId: assigned.id,
        requireTeamAssignee: true,
        dueDate: actionForm.dueDate,
        reviewDate: actionForm.reviewDate,
        successCriteria: actionForm.successCriteria.trim(),
        evaluationMode: actionForm.evaluationMode,
        priority: actionForm.priority,
        status: 'planned',
      });
      setShowActionForm(false);
      setActionForm({
        title: '',
        description: '',
        instructions: '',
        ownerUserId: '',
        dueDate: '',
        reviewDate: '',
        successCriteria: '',
        evaluationMode: 'automatic_threshold',
        priority: 'medium',
      });
      setError(null);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível criar o plano de ação.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleAdvanceAction = async (action: RiskAction, status: RiskAction['status']) => {
    try {
      setError(null);
      await put(`/management/actions/${action.id}`, { ...action, status, version: action.version });
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível atualizar a medida.');
    }
  };

  const handleImplementAction = async (action: RiskAction) => {
    if (!implementationNotes.trim()) return setError('Descreva brevemente o que foi executado.');
    try {
      setError(null);
      await post(`/management/actions/${action.id}/implementation`, {
        description: implementationNotes.trim(), completedAt: implementationDate, version: action.version,
      });
      setImplementationActionId(null);
      setImplementationNotes('');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível registrar a execução.');
    }
  };

  const handleAddActionEvidence = async (action: RiskAction) => {
    if (!evidenceDescription.trim()) return setError('Descreva a evidência da medida.');
    try {
      setSavingAction(true);
      await post(`/management/actions/${action.id}/evidence`, { description: evidenceDescription.trim(), url: evidenceUrl.trim(), version: action.version });
      setEvidenceActionId(null);
      setEvidenceDescription('');
      setEvidenceUrl('');
      setError(null);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível anexar a evidência.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleReviewAction = async (action: RiskAction, status: 'effective' | 'ineffective') => {
    if (!reviewNotes.trim()) return setError('Registre o resultado da verificação de eficácia.');
    try {
      setError(null);
      await put(`/management/actions/${action.id}`, { ...action, status, review: reviewNotes.trim(), version: action.version });
      setReviewActionId(null);
      setReviewNotes('');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível registrar a eficácia.');
    }
  };

  // ─── Filter ─────────────────────────────────────────────────────────────
  const filtered = filterStatus === 'all'
    ? assessments
    : assessments.filter((a) => a.status === filterStatus);
  const visibleAssessments = filtered.filter((a) => {
    const query = search.trim().toLocaleLowerCase('pt-BR');
    const sourceReport = reports.find((report) => report.id === a.reportId);
    const matchesSearch = !query || [a.title, a.groupExposed, a.hazard, factorLabel(a.factor), sourceReport?.title, sourceReport?.cycle]
      .some((value) => value?.toLocaleLowerCase('pt-BR').includes(query));
    const matchesCell = !matrixFilter || (Number(a.severity) === matrixFilter.severity && Number(a.probability) === matrixFilter.probability);
    return matchesSearch && matchesCell;
  }).sort((a, b) => {
    const scoreA = a.riskScore || Number(a.severity) * Number(a.probability) || 0;
    const scoreB = b.riskScore || Number(b.severity) * Number(b.probability) || 0;
    return scoreB - scoreA;
  });

  // ─── Matrix cell renderer ───────────────────────────────────────────────
  const MatrixCell: React.FC<{ s: number; p: number }> = ({ s, p }) => {
    const score = s * p;
    const level = calcRiskLevel(score);
    const isActive = form.severity === s && form.probability === p;
    return (
      <button
        className={`matrix-cell matrix-cell--${level} ${isActive ? 'matrix-cell--active' : ''}`}
        onClick={() => { setField('severity', s); setField('probability', p); }}
        title={`Severidade ${s} × Probabilidade ${p} = ${score} (${RISK_LEVEL_LABELS[level]})`}
        aria-label={`Severidade ${s}, Probabilidade ${p}, Risco ${RISK_LEVEL_LABELS[level]}`}
        aria-pressed={isActive}
      >
        {score}
      </button>
    );
  };

  return (
    <div className="page-container">

      {/* ── Cabeçalho ─────────────────────────────────────────────────── */}
      <div className="page-header" data-tour="risk-tabs">
        <div>
          <h1 className="page-title">Avaliar riscos</h1>
          <p className="page-subtitle">Revise fatores dos ciclos e decida quais exigem ação.</p>
        </div>
        <button className="btn btn-primary" onClick={() => onNavigateToResults?.()}>
          <i className="fa-solid fa-chart-column mr-2" aria-hidden="true" />
          Revisar resultados
        </button>
      </div>

      {pendingSignalCount > 0 && (
        <div className="notice-box notice-box--info mb-4" role="status">
          <i className="fa-solid fa-bell notice-icon" aria-hidden="true" />
          <span className="flex-1">
            <strong>{pendingSignalCount} {pendingSignalCount === 1 ? 'novo sinal aguarda' : 'novos sinais aguardam'} revisão.</strong>
            {' '}Veja as recomendações do ciclo e adote, ajuste ou descarte cada uma.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigateToResults?.()}>
            Revisar sinais
          </button>
        </div>
      )}

      <section className="risk-overview" aria-label="Resumo de avaliações de risco">
        <div className="risk-overview-stats">
          <div className="risk-stat"><span>Em avaliação</span><strong>{assessments.filter((a) => a.status === 'investigating').length}</strong></div>
          <div className="risk-stat"><span>Aguardando matriz</span><strong>{assessments.filter((a) => a.status === 'investigating' && (a.severity == null || a.probability == null)).length}</strong></div>
          <div className="risk-stat"><span>Prioridade alta ou crítica</span><strong>{assessments.filter((a) => a.severity != null && a.probability != null && ['alto', 'critico'].includes(normalizedLevel(a.riskLevel, a.riskScore || (Number(a.severity) * Number(a.probability))))).length}</strong></div>
        </div>
        <button type="button" className="risk-matrix-toggle" aria-expanded={showMatrix} onClick={() => setShowMatrix(!showMatrix)}>
          <span><i className="fa-solid fa-table-cells-large" aria-hidden="true" /> {showMatrix ? 'Ocultar matriz técnica' : 'Ver matriz 5×5'}</span>
          <i className={`fa-solid ${showMatrix ? 'fa-chevron-up' : 'fa-chevron-down'}`} aria-hidden="true" />
        </button>
        {showMatrix && <div className="risk-matrix risk-matrix--overview">
          <div className="risk-matrix-heading">
            <div><h2>Matriz de priorização</h2><p>Linhas = severidade · colunas = probabilidade · 1 = muito baixa · 5 = muito alta. Selecione uma célula para localizar achados.</p></div>
            {matrixFilter && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMatrixFilter(null)}>Limpar filtro</button>}
          </div>
          <div className="matrix-overview-grid" role="grid" aria-label="Matriz de riscos registrados por severidade e probabilidade">
            <div className="matrix-overview-corner">S × P</div>
            {[1, 2, 3, 4, 5].map((p) => <div key={`p${p}`} className="matrix-header">P{p}</div>)}
            {[5, 4, 3, 2, 1].flatMap((s) => [
              <div key={`s${s}`} className="matrix-row-label">S{s}</div>,
              ...[1, 2, 3, 4, 5].map((p) => {
                const cellCount = assessments.filter((a) => Number(a.severity) === s && Number(a.probability) === p).length;
                const level = calcRiskLevel(s * p);
                const active = matrixFilter?.severity === s && matrixFilter?.probability === p;
                return <button key={`${s}-${p}`} type="button" className={`matrix-cell matrix-cell--${level} ${active ? 'matrix-cell--active' : ''}`} onClick={() => setMatrixFilter(active ? null : { severity: s, probability: p })} aria-pressed={active} aria-label={`Severidade ${s}, probabilidade ${p}, ${cellCount} achados, ${RISK_LEVEL_LABELS[level]}`} title={`S${s} × P${p}: ${cellCount} achado(s) · ${RISK_LEVEL_LABELS[level]}`}><strong>{cellCount}</strong><small>{s * p}</small></button>;
              }),
            ])}
          </div>
          <div className="matrix-overview-legend"><span>Pontuação: severidade × probabilidade</span><span className="matrix-legend-low">Baixo · 1–4</span><span className="matrix-legend-medium">Médio · 5–9</span><span className="matrix-legend-high">Alto · 10–15</span><span className="matrix-legend-critical">Crítico · 16–25</span></div>
        </div>}
      </section>

      {/* ── Filtros de status ──────────────────────────────────────────── */}
      <div className="filter-tabs" role="tablist">
        {(['all', 'investigating', 'evaluated', 'controlled', 'dismissed'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={filterStatus === s}
            className={`filter-tab ${filterStatus === s ? 'active filter-tab--active' : ''}`}
            onClick={() => setFilterStatus(s)}
          >
            {{ all: 'Todos', investigating: 'Em investigação', evaluated: 'Avaliados', controlled: 'Risco controlado', dismissed: 'Dispensados' }[s]}
            <span className="filter-tab-count">
              {s === 'all' ? assessments.length : assessments.filter((a) => a.status === s).length}
            </span>
          </button>
        ))}
      </div>

      <div className="risk-list-tools">
        <div><h2 className="risk-list-title">Avaliações</h2><p className="risk-list-subtitle">Pesquise por risco, grupo ou pesquisa de origem.</p><label className="risk-search"><i className="fa-solid fa-magnifying-glass" aria-hidden="true" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar risco, grupo ou pesquisa" aria-label="Buscar risco, grupo ou pesquisa de origem" /></label></div>
        <span className="text-sm color-text-muted">{visibleAssessments.length} de {filtered.length} achado(s)</span>
      </div>
      {matrixFilter && <p className="risk-filter-note">Filtro da matriz: severidade {matrixFilter.severity} × probabilidade {matrixFilter.probability}. <button type="button" onClick={() => setMatrixFilter(null)}>Remover</button></p>}

      {/* ── Lista de achados ───────────────────────────────────────────── */}
      {loading ? (
        <div className="skeleton-list">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton skeleton-row" />)}
        </div>
      ) : visibleAssessments.length === 0 ? (
        <GuidedEmptyState
          icon="fa-shield-halved"
          title={assessments.length === 0 ? 'Nenhum fator em avaliação' : 'Nenhum risco encontrado com estes filtros'}
          description={assessments.length === 0 ? 'Abra os resultados de um ciclo e selecione um fator para iniciar a avaliação técnica.' : 'Limpe a busca ou escolha outra célula da matriz para localizar os riscos.'}
          hint={assessments.length === 0 ? undefined : 'Cada avaliação pode gerar medidas com responsável, prazo e critério de eficácia.'}
          primaryAction={assessments.length === 0 ? {
            label: 'Ver resultados dos ciclos',
            icon: 'fa-chart-column',
            onClick: onNavigateToResults || (() => {}),
          } : undefined}
        />
      ) : (
        <div className="assessment-list">
          {visibleAssessments.map((a) => {
            const score = a.riskScore || (Number(a.severity) * Number(a.probability)) || 0;
            const hasMatrixScore = a.severity != null && a.probability != null;
            const level = hasMatrixScore ? normalizedLevel(a.riskLevel, score) : null;
            const sourceReport = reports.find((report) => report.id === a.reportId);
            const linkedActions = actions.filter((action) => action.assessmentId === a.id);
            const nextAction = linkedActions.find((action) => ['planned', 'in_progress', 'implemented'].includes(action.status)) || linkedActions[0];
            return (
              <article
                key={a.id}
                className="assessment-card"
              >
                <div className="assessment-card-header">
                  <span className={level ? RISK_LEVEL_CSS[level] : 'status-pill status-pill--pending'}>
                    {level ? RISK_LEVEL_LABELS[level] : 'A classificar'}
                  </span>
                  <span className={`status-pill status-pill--${a.status}`}>
                    {{ investigating: 'Em investigação', evaluated: 'Avaliado', controlled: 'Risco controlado', dismissed: 'Dispensado' }[a.status]}
                  </span>
                </div>
                <h3 className="assessment-title">{a.title}</h3>
                <div className="risk-card-content">
                  <div className="risk-card-context">
                    <span className="risk-card-group"><i className="fa-solid fa-users" aria-hidden="true" /> {a.groupExposed || 'Grupo exposto não informado'}</span>
                    <span className="risk-card-factor">{factorLabel(a.factor)}</span>
                    <button type="button" className="risk-source-link" onClick={() => onNavigateToResults?.(a.reportId)}>
                      <i className="fa-solid fa-chart-column" aria-hidden="true" />
                      {sourceReport ? `${sourceReport.title} · ${sourceReport.cycle}` : 'Abrir pesquisa de origem'}
                    </button>
                    {a.hazard && <p><strong>Fonte:</strong> {a.hazard}</p>}
                    {a.consequence && <p><strong>Impacto possível:</strong> {a.consequence}</p>}
                  </div>
                  <div className="risk-card-action">
                    <span className="risk-card-section-label">Próximo passo</span>
                    {nextAction ? <><strong>{nextAction.title}</strong><span>{ACTION_STATUS_LABELS[nextAction.status]} · {nextAction.owner}</span><span>Prazo: {formatDate(nextAction.dueDate)}</span></> : <span>{a.status === 'evaluated' ? 'Nenhuma medida vinculada. Abra para planejar uma ação.' : 'Conclua a avaliação para planejar uma medida.'}</span>}
                  </div>
                </div>
                <div className="assessment-score">{hasMatrixScore ? <><span>Prioridade</span><strong>{score} de 25</strong><span className="text-muted">Severidade {a.severity} × Probabilidade {a.probability}</span></> : <><span>Próxima etapa</span><strong>Definir na avaliação</strong></>}<button type="button" className="risk-card-open risk-card-open-button" onClick={() => { setSelected(a); setError(null); }} aria-label={`Abrir detalhes de ${a.title}`}>Abrir detalhes <i className="fa-solid fa-arrow-right" aria-hidden="true" /></button></div>
              </article>
            );
          })}
        </div>
      )}

      {/* ── Modal: Novo achado ─────────────────────────────────────────── */}
      {showForm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Iniciar avaliação técnica de fator">
          <div className="modal-panel modal-panel--xl">
            <div className="modal-header">
              <div><h2 className="modal-title">Iniciar avaliação técnica</h2><p className="text-sm color-text-muted">Fator selecionado nos resultados do ciclo.</p></div>
              <button className="modal-close" onClick={dismissNewFinding} aria-label="Fechar">
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>

            <div className="modal-body form-grid">

              {/* Resultado de pesquisa */}
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor="as-report">Resultado de Pesquisa (Publicado) <span className="required">*</span></label>
                {reports.length === 0 ? (
                  <p className="form-hint text-warning">
                    <i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true" />
                    Nenhum resultado publicado. Publique um ciclo de pesquisa antes de registrar achados.
                  </p>
                ) : (
                  <select
                    id="as-report"
                    className="form-select"
                    value={form.reportId}
                    onChange={(e) => { setField('reportId', e.target.value); setField('factor', ''); }}
                  >
                    <option value="">— Selecione o resultado —</option>
                    {reports.map((r) => (
                      <option key={r.id} value={r.id}>{r.title} — {r.cycle}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Fator */}
              <div className="form-group">
                <label className="form-label" htmlFor="as-factor">Fator de Risco <span className="required">*</span></label>
                <select
                  id="as-factor"
                  className="form-select"
                  value={form.factor}
                  onChange={(e) => setField('factor', e.target.value)}
                  disabled={!form.reportId}
                >
                  <option value="">— Selecione o fator —</option>
                  {availableFactors.map((f) => (
                    <option key={f.key} value={f.key}>
                      {factorLabel(f.key)} (média: {f.mean?.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Grupo exposto */}
              <div className="form-group">
                <label className="form-label" htmlFor="as-group">Grupo Exposto</label>
                <input
                  id="as-group"
                  className="form-input"
                  type="text"
                  placeholder="Ex.: Setor Financeiro, turno tarde"
                  value={form.groupExposed}
                  onChange={(e) => setField('groupExposed', e.target.value)}
                />
              </div>

              {/* Título */}
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor="as-title">Título do Achado <span className="required">*</span></label>
                <input
                  id="as-title"
                  className="form-input"
                  type="text"
                  placeholder="Ex.: Sobrecarga cognitiva — setor de atendimento ao cliente"
                  value={form.title}
                  onChange={(e) => setField('title', e.target.value)}
                  maxLength={160}
                />
              </div>

              {/* Contexto (2ª camada) */}
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor="as-context">
                  Contexto Organizacional
                  <span className="form-hint"> (2ª camada — interpretação descritiva)</span>
                </label>
                <textarea
                  id="as-context"
                  className="form-textarea"
                  rows={3}
                  placeholder="Descreva o contexto, histórico e dados observados que sustentam este achado…"
                  value={form.context}
                  onChange={(e) => setField('context', e.target.value)}
                />
              </div>

              {/* Matriz 5x5 ─────────────────────────────────────────── */}
              <div className="form-group form-group--full">
                <p className="form-label">Matriz de Risco 5×5 — Severidade × Probabilidade</p>
                <p className="form-hint mb-2">
                  Clique na célula que representa a combinação de severidade (linhas) e probabilidade (colunas).
                  Pontuação: <strong>{riskScore ?? 'a definir'}</strong>
                  {riskLevel && <> — <span className={RISK_LEVEL_CSS[riskLevel]}>{RISK_LEVEL_LABELS[riskLevel]}</span></>}
                </p>

                <div className="risk-matrix" role="grid" aria-label="Matriz de risco 5x5 severidade por probabilidade">
                  <div className="matrix-axis-label matrix-axis-col">Probabilidade →</div>
                  <div className="matrix-grid">
                    <div className="matrix-header-row">
                      <div className="matrix-corner" />
                      {[1, 2, 3, 4, 5].map((p) => (
                        <div key={p} className="matrix-header">P{p}</div>
                      ))}
                    </div>
                    {[5, 4, 3, 2, 1].map((s) => (
                      <div key={s} className="matrix-row" role="row">
                        <div className="matrix-row-label">S{s}</div>
                        {[1, 2, 3, 4, 5].map((p) => (
                          <MatrixCell key={p} s={s} p={p} />
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="matrix-axis-label matrix-axis-row">↑ Severidade</div>
                </div>
              </div>

              {/* Classificação */}
              <div className="form-group">
                <label className="form-label" htmlFor="as-classification">Prioridade Técnica</label>
                <select
                  id="as-classification"
                  className="form-select"
                  value={form.classification}
                  onChange={(e) => setField('classification', e.target.value)}
                >
                  <option value="pending">Aguardando classificação</option>
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                </select>
              </div>

              {/* Campos avançados progressivos */}
              <details className="form-group form-group--full">
                <summary className="form-label cursor-pointer">Campos avançados (perigo, consequência e controles existentes)</summary>
                <div className="form-grid mt-3">
                  <div className="form-group">
                    <label className="form-label" htmlFor="as-hazard">Perigo / Fonte de Risco</label>
                    <input
                      id="as-hazard"
                      className="form-input"
                      type="text"
                      placeholder="Ex.: Demandas emocionais excessivas, conflito com clientes"
                      value={form.hazard}
                      onChange={(e) => setField('hazard', e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="as-consequence">Consequência Potencial</label>
                    <input
                      id="as-consequence"
                      className="form-input"
                      type="text"
                      placeholder="Ex.: Esgotamento, absenteísmo, afastamentos"
                      value={form.consequence}
                      onChange={(e) => setField('consequence', e.target.value)}
                    />
                  </div>
                  <div className="form-group form-group--full">
                    <label className="form-label" htmlFor="as-measures">
                      Medidas Existentes
                      <span className="form-hint"> (3ª camada — hipótese técnica)</span>
                    </label>
                    <textarea
                      id="as-measures"
                      className="form-textarea"
                      rows={2}
                      placeholder="Quais medidas de controle já existem? São eficazes?"
                      value={form.existingMeasures}
                      onChange={(e) => setField('existingMeasures', e.target.value)}
                    />
                  </div>
                </div>
              </details>

              {/* Aviso camadas */}
              <div className="form-group form-group--full">
                <div className="notice-box notice-box--warn">
                  <i className="fa-solid fa-triangle-exclamation notice-icon" aria-hidden="true" />
                  <span>
                    <strong>Este registro inicia como "Em investigação".</strong> A conclusão da
                    avaliação (4ª camada — decisão técnica) exige validação explícita do avaliador
                    habilitado. O sistema nunca auto-avalia um achado de risco.
                  </span>
                </div>
              </div>

              {error && <div className="form-group form-group--full"><p className="form-error">{error}</p></div>}
            </div>

            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={dismissNewFinding}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSubmit} disabled={saving || reports.length === 0}>
                {saving
                  ? <><i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden="true" />Registrando…</>
                  : <><i className="fa-solid fa-floppy-disk mr-2" aria-hidden="true" />Iniciar avaliação</>
                }
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Detalhe / Avaliação do achado ──────────────────────── */}
      {selected && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Detalhe do achado de risco">
          <div className="modal-panel modal-panel--lg">
            <div className="modal-header">
              <div>
                <div className="mb-1 flex gap-2 flex-wrap">
                  {selected.severity != null && selected.probability != null ? (() => {
                    const selectedLevel = normalizedLevel(selected.riskLevel, selected.riskScore || (Number(selected.severity) * Number(selected.probability)));
                    return <span className={RISK_LEVEL_CSS[selectedLevel]}>{RISK_LEVEL_LABELS[selectedLevel]}</span>;
                  })() : <span className="status-pill status-pill--pending">A classificar</span>}
                  <span className={`status-pill status-pill--${selected.status}`}>
                    {{ investigating: 'Em investigação', evaluated: 'Avaliado', controlled: 'Risco controlado', dismissed: 'Dispensado' }[selected.status]}
                  </span>
                </div>
                <h2 className="modal-title">{selected.title}</h2>
                <p className="text-sm color-text-muted">{factorLabel(selected.factor)} · {reports.find((report) => report.id === selected.reportId)?.cycle || 'Resultado do ciclo'}</p>
                <button type="button" className="risk-source-link" onClick={() => onNavigateToResults?.(selected.reportId)}>
                  <i className="fa-solid fa-chart-column" aria-hidden="true" />
                  {reports.find((report) => report.id === selected.reportId)?.title || 'Abrir pesquisa de origem'}
                </button>
              </div>
              <button className="modal-close" onClick={() => { setSelected(null); setError(null); }} aria-label="Fechar">
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>

            <div className="modal-body detail-grid">
              <div className="detail-row detail-row--full">
                <span className="detail-label">Avaliação do fator</span>
              </div>
              {selected.severity != null && selected.probability != null && (
                <div className="detail-row">
                  <span className="detail-label">Prioridade na matriz 5×5</span>
                  <p className="detail-text"><strong>{selected.riskScore ?? (Number(selected.severity) * Number(selected.probability))} pontos</strong> · Severidade {selected.severity} × Probabilidade {selected.probability}</p>
                </div>
              )}
              {selected.groupExposed && (
                <div className="detail-row">
                  <span className="detail-label">Grupo exposto</span>
                  <p className="detail-text">{selected.groupExposed}</p>
                </div>
              )}
              {selected.status === 'investigating' && !isViewer ? (
                <div className="detail-row detail-row--full">
                  <label className="detail-label" htmlFor="risk-observation">O que foi observado?</label>
                  <textarea id="risk-observation" className="form-textarea" rows={3} placeholder="Resuma o resultado ou a condição de trabalho que precisa ser analisada." value={selected.context || ''} onChange={(event) => setSelected({ ...selected, context: event.target.value })} />
                </div>
              ) : selected.context ? (
                <div className="detail-row detail-row--full">
                  <span className="detail-label">Contexto observado</span>
                  <p className="detail-text">{selected.context}</p>
                </div>
              ) : null}
              {selected.recommendedAction && (
                <div className="detail-row detail-row--full">
                  <span className="detail-label">Medida sugerida pela plataforma</span>
                  <p className="detail-text">{selected.recommendedAction}</p>
                </div>
              )}
              <RiskEvidencePanel
                key={selected.id}
                assessmentId={selected.id}
                surveyId={reports.find((report) => report.id === selected.reportId)?.surveyId}
                sourceTitle={reports.find((report) => report.id === selected.reportId)?.title || 'Resultado do ciclo vinculado'}
                cycle={reports.find((report) => report.id === selected.reportId)?.cycle}
                role={role}
              />
              {(selected.hazard || selected.consequence || selected.existingMeasures) && (
                <details className="detail-row detail-row--full detail-disclosure">
                  <summary className="detail-label">Detalhes técnicos</summary>
                  <p className="detail-text">
                    {selected.hazard ? `Perigo: ${selected.hazard}. ` : ''}
                    {selected.consequence ? `Consequência: ${selected.consequence}. ` : ''}
                    {selected.existingMeasures ? `Controles existentes: ${selected.existingMeasures}` : ''}
                  </p>
                </details>
              )}

              {selected.status === 'investigating' && !isViewer && (
                <details className="detail-row detail-row--full detail-disclosure">
                  <summary className="detail-label">Prioridade técnica · {selected.severity != null && selected.probability != null ? `${selected.riskScore ?? selected.severity * selected.probability} pontos` : 'definir na matriz 5×5'}</summary>
                  <p className="detail-text">Defina severidade e probabilidade após revisar o resultado e o contexto.</p>
                  <div className="matrix-overview-grid risk-detail-matrix" role="grid" aria-label="Definir severidade e probabilidade do risco">
                    <div className="matrix-overview-corner">S × P</div>
                    {[1, 2, 3, 4, 5].map((p) => <div key={`detail-p-${p}`} className="matrix-header">P{p}</div>)}
                    {[5, 4, 3, 2, 1].flatMap((s) => [
                      <div key={`detail-s-${s}`} className="matrix-row-label">S{s}</div>,
                      ...[1, 2, 3, 4, 5].map((p) => {
                        const active = selected.severity === s && selected.probability === p;
                        const cellScore = s * p;
                        return <button key={`detail-${s}-${p}`} type="button" className={`matrix-cell matrix-cell--${calcRiskLevel(cellScore)} ${active ? 'matrix-cell--active' : ''}`} aria-pressed={active} aria-label={`Severidade ${s}, probabilidade ${p}, ${cellScore} pontos`} onClick={() => setSelected({ ...selected, severity: s, probability: p, riskScore: cellScore, riskLevel: calcRiskLevel(cellScore) })}>{cellScore}</button>;
                      }),
                    ])}
                  </div>
                </details>
              )}

              {/* Decisão técnica — 4ª camada */}
              {selected.status === 'investigating' && !isViewer && (
                <div className="detail-row detail-row--full">
                  <label className="detail-label" htmlFor="risk-decision">Decisão técnica</label>
                  <textarea
                    id="risk-decision"
                    className="form-textarea"
                    rows={3}
                    placeholder="Registre a decisão técnica do avaliador habilitado antes de concluir…"
                    value={selected.decision || ''}
                    onChange={(e) => setSelected({ ...selected, decision: e.target.value })}
                  />
                </div>
              )}
              {['evaluated', 'controlled'].includes(selected.status) && selected.decision && (
                <div className="detail-row detail-row--full">
                  <span className="detail-label">Decisão técnica</span>
                  <p className="detail-text">{selected.decision}</p>
                </div>
              )}

              <div className="detail-row detail-row--full">
                <div className="risk-actions-heading">
                  <div>
                    <span className="detail-label">Medidas</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {onNavigateToActions && (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={onNavigateToActions}>
                        Ver no Plano de Ação →
                      </button>
                    )}
                    {selected.status === 'evaluated' && !isViewer && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setActionForm({
                            title: selected.recommendedAction?.slice(0, 160) || '',
                            description: selected.recommendedAction || '',
                            instructions: '',
                            ownerUserId: '',
                            dueDate: '',
                            reviewDate: '',
                            successCriteria: selected.recommendedAction
                              ? `Acompanhar a mudança em ${factorLabel(selected.factor)} no próximo ciclo comparável.`
                              : '',
                            evaluationMode: 'automatic_threshold',
                            priority: 'medium',
                          });
                          setShowActionForm(true);
                          setError(null);
                        }}
                      >
                        + Nova medida
                      </button>
                    )}
                  </div>
                </div>
                {actions.filter((action) => action.assessmentId === selected.id).length === 0 ? (
                  <p className="risk-actions-empty">Nenhuma medida vinculada. {selected.status !== 'evaluated' ? 'Conclua a avaliação técnica para habilitar o plano de ação.' : 'Crie uma medida com responsável, prazo e verificação de eficácia.'}</p>
                ) : <div className="risk-linked-actions">{actions.filter((action) => action.assessmentId === selected.id).map((action) => (
                  <article className="risk-linked-action" key={action.id}>
                    <div>
                      <strong>{action.title}</strong>
                      <span className="status-pill status-pill--action">{ACTION_STATUS_LABELS[action.status]}</span>
                    </div>
                    <p>{action.description || action.successCriteria}</p>
                    {action.instructions && <small>Instruções: {action.instructions}</small>}
                    <div className="risk-action-meta">
                      <small>Responsável: {action.owner}{action.ownerActive === false ? ' (conta desativada)' : ''}</small>
                      <small>Prazo: {formatDate(action.dueDate)} · Revisão: {formatDate(action.reviewDate)}</small>
                    </div>

                    <details className="risk-action-disclosure">
                      <summary>Critério e histórico</summary>
                      <small>Critério: {action.successCriteria} ({action.evaluationMode === 'technical_review' ? 'revisão técnica' : `limiar ${action.successThreshold ?? 0.3}`})</small>

                    <div className="risk-action-record">
                      <strong>Execução</strong>
                      {action.implementationRecord ? (
                        <span>
                          Implantada em {formatDate(action.implementationRecord.completedAt)}: {action.implementationRecord.description}
                        </span>
                      ) : (
                        <span>Aguardando execução pelo responsável.</span>
                      )}
                      {!!action.evidence?.length && <span> · Apoios opcionais: {action.evidence.length}</span>}
                    </div>

                    <div className="risk-action-record">
                      <strong>Resultado do acompanhamento</strong>
                      {action.reviewOutcome ? (
                        <span>
                          {action.reviewOutcome.outcome === 'improved'
                            ? action.reviewOutcome.needsTechnicalReview
                              ? 'Melhora observada · encaminhada para revisão técnica'
                              : 'Melhora compatível com o critério'
                            : action.reviewOutcome.outcome === 'worsened'
                              ? 'Piora observada · alerta enviado à equipe'
                              : 'Sem mudança suficiente para concluir'}{' '}
                          ({action.reviewOutcome.baselineScore ?? '—'} → {action.reviewOutcome.measurementScore ?? '—'}). Comparação indica associação observada, não causalidade.
                        </span>
                      ) : action.latestMeasurementNote ? (
                        <span>Inconclusivo / aguardando ciclo comparável: {action.latestMeasurementNote}</span>
                      ) : (
                        <span>Aguardando publicação de ciclo comparável após a execução.</span>
                      )}
                      {!!action.measurementHistory?.length && (
                        <span> · {action.measurementHistory.length} ciclo(s) comparado(s) no histórico.</span>
                      )}
                    </div>
                    </details>

                    {!isViewer && (
                      <div className="risk-action-controls">
                        {action.status === 'planned' && <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleAdvanceAction(action, 'in_progress')}>Iniciar execução</button>}
                        {action.status === 'ineffective' && <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleAdvanceAction(action, 'in_progress')}>Replanejar medida</button>}
                        {['planned', 'in_progress'].includes(action.status) && <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setEvidenceActionId(evidenceActionId === action.id ? null : action.id); setEvidenceDescription(''); setEvidenceUrl(''); setError(null); }}>Adicionar apoio (opcional)</button>}
                        {action.status === 'in_progress' && <button type="button" className="btn btn-secondary btn-xs" onClick={() => { setImplementationActionId(implementationActionId === action.id ? null : action.id); setImplementationNotes(''); setImplementationDate(new Date().toLocaleDateString('sv-SE')); setError(null); }}>Registrar execução</button>}
                        {action.status === 'implemented' && dateKey(action.reviewDate) && dateKey(action.reviewDate) <= new Date().toLocaleDateString('sv-SE') && <button type="button" className="btn btn-primary btn-xs" onClick={() => { setReviewActionId(reviewActionId === action.id ? null : action.id); setReviewNotes(''); setError(null); }}>Verificar eficácia</button>}
                      </div>
                    )}
                    {implementationActionId === action.id && !isViewer && <div className="risk-evidence-form"><p className="form-hint">Para registrar a implantação, basta data e descrição curta. Anexo não é obrigatório.</p><label className="form-label" htmlFor={`implementation-date-${action.id}`}>Data da execução</label><input id={`implementation-date-${action.id}`} type="date" className="form-input" value={implementationDate} onChange={(e) => setImplementationDate(e.target.value)} /><label className="form-label" htmlFor={`implementation-${action.id}`}>O que foi feito? <span className="required">*</span></label><textarea id={`implementation-${action.id}`} className="form-textarea" rows={2} value={implementationNotes} onChange={(e) => setImplementationNotes(e.target.value)} placeholder="Ex.: redistribuição das demandas aprovada na reunião da equipe." /><button type="button" className="btn btn-primary btn-xs" onClick={() => handleImplementAction(action)}>Salvar registro da execução</button></div>}
                    {evidenceActionId === action.id && !isViewer && <div className="risk-evidence-form"><p className="form-hint">Apoio opcional (link de ata ou procedimento existente).</p><label className="form-label" htmlFor={`evidence-${action.id}`}>Descrição do apoio</label><textarea id={`evidence-${action.id}`} className="form-textarea" rows={2} value={evidenceDescription} onChange={(e) => setEvidenceDescription(e.target.value)} placeholder="Ex.: ata da reunião de mudança do processo." /><label className="form-label" htmlFor={`evidence-url-${action.id}`}>Link HTTPS (opcional)</label><input id={`evidence-url-${action.id}`} className="form-input" type="url" value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} placeholder="https://…" /><button type="button" className="btn btn-primary btn-xs" disabled={savingAction} onClick={() => handleAddActionEvidence(action)}>{savingAction ? 'Salvando…' : 'Salvar apoio'}</button></div>}
                    {action.status === 'implemented' && dateKey(action.reviewDate) > new Date().toLocaleDateString('sv-SE') && <p className="risk-action-wait">Revisão prevista para {formatDate(action.reviewDate)}.</p>}
                    {reviewActionId === action.id && !isViewer && <div className="risk-evidence-form"><label className="form-label" htmlFor={`review-${action.id}`}>Resultado observado na revisão <span className="required">*</span></label><textarea id={`review-${action.id}`} className="form-textarea" rows={2} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Compare os resultados com o critério de eficácia definido." /><div className="risk-action-controls"><button type="button" className="btn btn-secondary btn-xs" onClick={() => handleReviewAction(action, 'effective')}>Confirmar eficácia</button><button type="button" className="btn btn-warning btn-xs" onClick={() => handleReviewAction(action, 'ineffective')}>Registrar ineficácia</button></div></div>}
                  </article>
                ))}</div>}
              </div>

              {/* Aviso de não-diagnóstico */}
              <div className="detail-row detail-row--full">
                <div className="notice-box notice-box--warn">
                  <i className="fa-solid fa-triangle-exclamation notice-icon" aria-hidden="true" />
                  <span>
                    Apoio à gestão do PGR. Não substitui avaliação profissional nem diagnóstico clínico.
                  </span>
                </div>
              </div>

              {error && <div className="detail-row detail-row--full"><p className="form-error">{error}</p></div>}
            </div>

            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => { setSelected(null); setError(null); }}>Fechar</button>
              {selected.status === 'investigating' && !isViewer && (
                <button
                  className="btn btn-primary"
                  onClick={() => handleEvaluate(selected)}
                  disabled={evaluating}
                  aria-label="Concluir avaliação — ação humana obrigatória"
                >
                  {evaluating
                    ? <><i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden="true" />Validando…</>
                    : <><i className="fa-solid fa-circle-check mr-2" aria-hidden="true" />Salvar avaliação</>
                  }
                </button>
              )}
              {selected.status === 'evaluated' && !isViewer && (() => {
                const linked = actions.filter((a) => a.assessmentId === selected.id);
                const canControl =
                  linked.some((a) => a.status === 'effective' && (a.reviewOutcome?.outcome === 'improved' || Boolean(a.review) || Boolean(a.evidence?.length))) &&
                  !linked.some((a) => ['planned', 'in_progress', 'implemented'].includes(a.status));
                return (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={evaluating || !canControl}
                    title={canControl ? 'Confirmar risco controlado com base em medida eficaz' : 'Requer medida eficaz com resultado/evidência compatível e nenhuma medida em aberto'}
                    onClick={() => handleSetAssessmentStatus(selected, 'controlled')}
                  >
                    <i className="fa-solid fa-shield-check mr-2" aria-hidden="true" />
                    Marcar Risco como Controlado
                  </button>
                );
              })()}
              {selected.status === 'controlled' && !isViewer && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={evaluating}
                  onClick={() => handleSetAssessmentStatus(selected, 'evaluated')}
                >
                  Reabrir para Acompanhamento
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {selected && showActionForm && (
        <div className="modal-backdrop modal-backdrop--nested" role="dialog" aria-modal="true" aria-label="Criar medida preventiva">
          <div className="modal-panel modal-panel--xl">
            <div className="modal-header"><div><h2 className="modal-title">Nova medida preventiva</h2><p className="text-sm color-text-muted">Vinculada ao risco: {selected.title}</p></div><button className="modal-close" onClick={() => setShowActionForm(false)} aria-label="Fechar"><i className="fa-solid fa-xmark" aria-hidden="true" /></button></div>
            <div className="modal-body form-grid">
              <div className="form-group form-group--full"><label className="form-label" htmlFor="risk-action-title">Medida proposta <span className="required">*</span></label><input id="risk-action-title" className="form-input" value={actionForm.title} onChange={(e) => setActionForm({ ...actionForm, title: e.target.value })} placeholder="Ex.: Redistribuir demandas do time" maxLength={160} /></div>
              <div className="form-group form-group--full"><label className="form-label" htmlFor="risk-action-description">Como será executada</label><textarea id="risk-action-description" className="form-textarea" rows={2} value={actionForm.description} onChange={(e) => setActionForm({ ...actionForm, description: e.target.value })} placeholder="Descreva o objetivo e etapas principais." /></div>
              <div className="form-group form-group--full"><label className="form-label" htmlFor="risk-action-instructions">Instruções para o responsável (opcional)</label><textarea id="risk-action-instructions" className="form-textarea" rows={2} value={actionForm.instructions} onChange={(e) => setActionForm({ ...actionForm, instructions: e.target.value })} placeholder="Orientações práticas exibidas na tela do responsável." /></div>
              <div className="form-group"><label className="form-label" htmlFor="risk-action-owner">Responsável da equipe <span className="required">*</span></label><select id="risk-action-owner" className="form-select" value={actionForm.ownerUserId} onChange={(e) => setActionForm({ ...actionForm, ownerUserId: e.target.value })}><option value="">Selecione uma pessoa</option>{assignees.map((person) => <option key={person.id} value={person.id}>{person.name}{person.jobTitle ? ` · ${person.jobTitle}` : ''}</option>)}</select>{assignees.length === 0 && <small className="form-hint">Convide responsáveis em Configurações → Equipe &amp; Lembretes.</small>}</div>
              <div className="form-group"><label className="form-label" htmlFor="risk-action-priority">Prioridade da medida</label><select id="risk-action-priority" className="form-select" value={actionForm.priority} onChange={(e) => setActionForm({ ...actionForm, priority: e.target.value as 'low' | 'medium' | 'high' })}><option value="high">Alta</option><option value="medium">Média</option><option value="low">Baixa</option></select></div>
              <div className="form-group"><label className="form-label" htmlFor="risk-action-due">Prazo de execução <span className="required">*</span></label><input id="risk-action-due" type="date" className="form-input" value={actionForm.dueDate} onChange={(e) => setActionForm({ ...actionForm, dueDate: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="risk-action-review">Data de revisão <span className="required">*</span></label><input id="risk-action-review" type="date" className="form-input" value={actionForm.reviewDate} onChange={(e) => setActionForm({ ...actionForm, reviewDate: e.target.value })} /></div>
              <div className="form-group form-group--full"><label className="form-label" htmlFor="risk-action-eval-mode">Modo de acompanhamento</label><select id="risk-action-eval-mode" className="form-select" value={actionForm.evaluationMode} onChange={(e) => setActionForm({ ...actionForm, evaluationMode: e.target.value as 'automatic_threshold' | 'technical_review' })}><option value="automatic_threshold">Conclusão automática se cumprir limiar mensurável (0,3 ponto)</option><option value="technical_review">Encaminhar para revisão técnica após o próximo ciclo</option></select></div>
              <div className="form-group form-group--full"><label className="form-label" htmlFor="risk-action-success">O que deve melhorar? <span className="required">*</span></label><textarea id="risk-action-success" className="form-textarea" rows={2} value={actionForm.successCriteria} onChange={(e) => setActionForm({ ...actionForm, successCriteria: e.target.value })} placeholder="Ex.: reduzir sobrecarga no fator Demandas." /><small className="form-hint">A comparação entre ciclos compara apenas instrumentos, fatores e públicos equivalentes. Indica associação observada, não causalidade.</small></div>
              {error && <div className="form-group form-group--full"><p className="form-error">{error}</p></div>}
            </div>
            <div className="modal-footer"><button className="btn btn-ghost" onClick={() => setShowActionForm(false)}>Cancelar</button><button className="btn btn-primary" disabled={savingAction} onClick={() => handleCreateAction(selected)}>{savingAction ? 'Salvando…' : 'Criar medida vinculada'}</button></div>
          </div>
        </div>
      )}
    </div>
  );
};
