/**
 * RiskAssessmentView — FASE 06 (EQ-009)
 *
 * Motor de Avaliação de Riscos Psicossociais — NR-1
 *
 * Prioriza sinais automaticamente com base nos resultados e mantém sua origem visível.
 * Sinais comparativos não viram severidade/probabilidade técnicas sem dados para isso.
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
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
  factors?: Array<{ key: string; label: string; average?: number; mean?: number; n?: number; level?: string; levelLabel?: string; delta?: number | null; trend?: string | null; previousAverage?: number | null }>;
  result?: Array<{ key: string; label: string; mean: number; average?: number; n?: number; level?: string; levelLabel?: string; delta?: number | null; trend?: string | null; previousAverage?: number | null }>;
}

interface Assessment {
  id: string;
  reportId: string;
  factor: string;
  title: string;
  context: string;
  existingMeasures: string;
  decision: string;
  recommendedActionTitle?: string | null;
  recommendedActionDescription?: string | null;
  status: 'investigating' | 'evaluated' | 'controlled' | 'dismissed' | 'resolved';
  classification: 'pending' | 'low' | 'medium' | 'high';
  version: number;
  review?: string;
  severity?: number | null;
  probability?: number | null;
  riskScore?: number | null;
  riskLevel?: 'aceitavel' | 'baixo' | 'medio' | 'alto' | 'critico' | null;
  triageLevel?: 'atencao' | 'cuidado' | 'comparative' | null;
  triageScore?: number | null;
  triageReason?: string | null;
  triageBasis?: string | null;
  priorityMethod?: string;
  priorityLabel?: string;
  priorityRank?: number;
  priorityBasis?: string;
  autoEvaluated?: boolean;
  groupExposed?: string;
  hazard?: string;
  consequence?: string;
  recommendedAction?: string | null;
  cycleReview?: {
    reportId: string;
    previousScore: number;
    score: number;
    delta: number;
    signalPresent: boolean;
    outcome: 'disappeared' | 'improved' | 'worsened' | 'unchanged';
  };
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
  onNavigateToActions?: () => void;
  onNavigateToResults?: (reportId?: string) => void;
  onClearSelection?: () => void;
  onSignalsViewed?: () => void;
  role?: string;
}

interface RiskSignal {
  id: string;
  reportId: string;
  factorKey: string;
  factorLabel: string;
  recommendation: { kind: string; level?: string; score?: number; reason: string; suggestedAction: string; basis?: string };
  urgencyRank: number;
  urgencyLabel: string;
  isNew: boolean;
  createdAt: string;
}

interface ActionRecommendation {
  factorKey: string;
  summary?: string;
  actionTitle?: string;
  actionDescription?: string;
  informationNeeded?: string | null;
  reason: string;
  suggestedAction: string;
  basis?: string;
  contextNote?: string | null;
  evidenceIdsUsed?: string[];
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

const TRIAGE_LABELS: Record<NonNullable<Assessment['triageLevel']>, string> = {
  atencao: 'Faixa de atenção',
  cuidado: 'Faixa de cuidado',
  comparative: 'Sinal comparativo',
};

function triageLabel(level?: Assessment['triageLevel'] | null) {
  return level ? TRIAGE_LABELS[level] : null;
}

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
  onNavigateToActions,
  onNavigateToResults,
  onClearSelection,
  onSignalsViewed,
  role,
}) => {
  const isViewer = role === 'viewer';
  const [reports, setReports] = useState<Report[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [riskSignals, setRiskSignals] = useState<RiskSignal[]>([]);
  const [signalDismissId, setSignalDismissId] = useState<string | null>(null);
  const [signalDismissReason, setSignalDismissReason] = useState('not_applicable');
  const [signalBusyId, setSignalBusyId] = useState<string | null>(null);
  const viewedSignalKeys = useRef(new Set<string>());
  const viewedRiskUpdateIds = useRef(new Set<string>());
  const onSignalsViewedRef = useRef(onSignalsViewed);
  onSignalsViewedRef.current = onSignalsViewed;
  const [actions, setActions] = useState<RiskAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Assessment | null>(null);
  const [detailRecommendation, setDetailRecommendation] = useState<ActionRecommendation | null>(null);
  const [detailEvidenceRevision, setDetailEvidenceRevision] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | 'investigating' | 'evaluated' | 'controlled' | 'dismissed' | 'resolved'>('all');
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
        get<{ reports?: Report[]; assessments: Assessment[]; actions?: RiskAction[]; riskSignals?: RiskSignal[] }>('/management/workspace'),
        get<Report[]>('/reports').catch(() => []),
        get<TeamAssignee[]>('/management/team/assignees').catch(() => []),
      ]);
      const loadedAssessments = ws.assessments || [];
      setAssessments(loadedAssessments);
      setRiskSignals(ws.riskSignals || []);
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
    if (!selected) {
      setDetailRecommendation(null);
      return;
    }
    let cancelled = false;
    setDetailRecommendation(null);
    get<ActionRecommendation[]>(`/management/recommendations/${encodeURIComponent(selected.reportId)}`)
      .then((rows) => {
        if (!cancelled) setDetailRecommendation(rows.find((row) => row.factorKey === selected.factor) || null);
      })
      .catch(() => { if (!cancelled) setDetailRecommendation(null); });
    return () => { cancelled = true; };
  }, [selected?.id, selected?.reportId, selected?.factor, detailEvidenceRevision]);

  useEffect(() => {
    const newSignals = riskSignals.filter((signal) => signal.isNew && !viewedSignalKeys.current.has(signal.id));
    if (!newSignals.length) return;
    if (typeof IntersectionObserver === 'undefined') {
      const keys = newSignals.map((signal) => `risk:${signal.reportId}:${signal.factorKey}`);
      newSignals.forEach((signal) => viewedSignalKeys.current.add(signal.id));
      post('/management/inbox/read', { category: 'riscos', keys }).then(() => onSignalsViewedRef.current?.()).catch(() => {});
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const key = (entry.target as HTMLElement).dataset.riskSignalKey;
        const signal = newSignals.find((item) => `risk:${item.reportId}:${item.factorKey}` === key);
        if (!signal || viewedSignalKeys.current.has(signal.id)) continue;
        viewedSignalKeys.current.add(signal.id);
        post('/management/inbox/read', { category: 'riscos', keys: [key] })
          .then(() => onSignalsViewedRef.current?.())
          .catch(() => { viewedSignalKeys.current.delete(signal.id); });
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.35 });
    document.querySelectorAll<HTMLElement>('[data-risk-signal-key]').forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [riskSignals]);

  useEffect(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-risk-update-id]')];
    if (!cards.length) return;
    const markViewed = (card: HTMLElement) => {
      const riskId = card.dataset.riskUpdateId;
      if (!riskId || viewedRiskUpdateIds.current.has(riskId)) return;
      viewedRiskUpdateIds.current.add(riskId);
      post('/management/inbox/read', { category: 'riscos', riskId })
        .then(() => onSignalsViewedRef.current?.())
        .catch(() => { viewedRiskUpdateIds.current.delete(riskId); });
    };
    if (typeof IntersectionObserver === 'undefined') {
      cards.forEach(markViewed);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
        markViewed(entry.target as HTMLElement);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.35 });
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [assessments]);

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
  const setField = (field: keyof FormState, value: string | number | null) => {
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
    const systemGenerated = Boolean(assessment.triageLevel || assessment.priorityMethod);
    const context = assessment.context || assessment.triageReason || '';
    const decision = assessment.decision || (systemGenerated
      ? assessment.triageLevel === 'comparative'
        ? 'Sinal comparativo aprovado para acompanhamento. A pesquisa não permite estimar severidade e probabilidade técnicas.'
        : 'Prioridade preventiva atribuída pelo sistema a partir do resultado agregado da pesquisa.'
      : '');
    if (!context || !decision) return setError('Esta avaliação ainda não tem dados suficientes para uma prioridade automática.');
    try {
      setEvaluating(true);
      await put(`/management/assessments/${assessment.id}`, {
        ...assessment,
        context,
        decision,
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

  const handleSignalDecision = async (signal: RiskSignal, choice: 'adopt' | 'dismiss') => {
    try {
      setSignalBusyId(signal.id);
      setError(null);
      let generated: ActionRecommendation | null = null;
      if (choice === 'adopt') {
        try {
          const rows = await get<ActionRecommendation[]>(`/management/recommendations/${encodeURIComponent(signal.reportId)}`);
          generated = rows.find((row) => row.factorKey === signal.factorKey) || null;
        } catch { /* A falha de IA não impede a decisão do usuário. */ }
      }
      await post(`/management/recommendations/${signal.reportId}/${encodeURIComponent(signal.factorKey)}/decision`, choice === 'adopt'
        ? {
          choice,
          actionText: generated?.actionTitle || signal.recommendation.suggestedAction,
          actionTitle: generated?.actionTitle,
          actionDescription: generated?.actionDescription,
          recommendationContext: generated?.summary || signal.recommendation.reason,
        }
        : { choice, reason: signalDismissReason });
      setSignalDismissId(null);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível registrar a decisão sobre o sinal.');
    } finally {
      setSignalBusyId(null);
    }
  };

  // ─── Filter ─────────────────────────────────────────────────────────────
  const filtered = filterStatus === 'all'
    ? assessments.filter((assessment) => assessment.status !== 'resolved')
    : assessments.filter((a) => a.status === filterStatus);
  const visibleAssessments = filtered.filter((a) => {
    const query = search.trim().toLocaleLowerCase('pt-BR');
    const sourceReport = reports.find((report) => report.id === a.reportId);
    const matchesSearch = !query || [a.title, a.groupExposed, a.hazard, factorLabel(a.factor), sourceReport?.title, sourceReport?.cycle]
      .some((value) => value?.toLocaleLowerCase('pt-BR').includes(query));
    return matchesSearch;
  }).sort((a, b) => {
    const scoreA = a.riskScore || Number(a.severity) * Number(a.probability) || 0;
    const scoreB = b.riskScore || Number(b.severity) * Number(b.probability) || 0;
    return scoreB - scoreA;
  });

  const detailReport = selected ? reports.find((report) => report.id === selected.reportId) : null;
  const detailFactor = selected
    ? detailReport?.factors?.find((factor) => factor.key === selected.factor)
      || detailReport?.result?.find((factor) => factor.key === selected.factor)
    : null;
  const detailAverage = selected?.triageScore ?? detailFactor?.average ?? detailFactor?.mean ?? null;
  const detailMatrixLevel = selected?.severity != null && selected?.probability != null
    ? normalizedLevel(selected.riskLevel, selected.riskScore || (Number(selected.severity) * Number(selected.probability)))
    : null;
  const detailTone = detailMatrixLevel === 'critico' ? 'critical'
    : detailMatrixLevel === 'alto' || selected?.triageLevel === 'atencao' ? 'high'
      : detailMatrixLevel === 'medio' || selected?.triageLevel === 'cuidado' ? 'medium'
        : detailMatrixLevel === 'baixo' || detailMatrixLevel === 'aceitavel' || detailFactor?.level === 'adequado' ? 'low'
          : detailFactor?.level === 'atencao' ? 'high'
            : detailFactor?.level === 'cuidado' ? 'medium'
          : 'comparison';
  const detailStatusLabel = detailMatrixLevel
    ? `Prioridade técnica ${RISK_LEVEL_LABELS[detailMatrixLevel].toLocaleLowerCase('pt-BR')}`
    : selected?.triageLevel === 'atencao' || selected?.triageLevel === 'cuidado'
      ? triageLabel(selected.triageLevel)
      : selected?.triageLevel === 'comparative' ? 'Sinal comparativo'
        : detailFactor?.levelLabel && detailFactor.level !== 'unclassified' ? detailFactor.levelLabel
          : 'Sem faixa automática';
  const detailTrendLabel = detailFactor?.trend === 'melhorou' ? 'Melhorou'
    : detailFactor?.trend === 'piorou' ? 'Piorou'
      : detailFactor?.trend === 'estavel' ? 'Estável'
        : null;
  const detailActions = selected ? actions.filter((action) => action.assessmentId === selected.id) : [];
  const detailSummary = selected?.status === 'investigating'
    ? detailRecommendation?.summary || selected?.context || selected?.triageReason || ''
    : selected?.context && selected.context !== selected.triageReason
      ? selected.context
      : detailRecommendation?.summary || selected?.context || selected?.triageReason || '';
  const detailActionTitle = selected?.status === 'investigating'
    ? detailRecommendation?.actionTitle || selected?.recommendedActionTitle || selected?.recommendedAction || detailRecommendation?.suggestedAction || ''
    : selected?.recommendedActionTitle || selected?.recommendedAction || detailRecommendation?.actionTitle || detailRecommendation?.suggestedAction || '';
  const detailActionDescription = selected?.status === 'investigating'
    ? detailRecommendation?.actionDescription || selected?.recommendedActionDescription || ''
    : selected?.recommendedActionDescription || detailRecommendation?.actionDescription || '';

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

      {!loading && riskSignals.length > 0 && (
        <section className="risk-signals" aria-labelledby="risk-signals-title">
          <div className="risk-signals-heading">
            <div><h2 id="risk-signals-title">Sinais encontrados nas pesquisas</h2><p>A plataforma prioriza cada sinal e sugere uma ação. Aprove para acompanhar ou descarte se não fizer sentido.</p></div>
            <span className="risk-signals-count">{riskSignals.length} pendente{riskSignals.length === 1 ? '' : 's'}</span>
          </div>
          <div className="risk-signals-list">
            {riskSignals.map((signal, index) => {
              const report = reports.find((item) => item.id === signal.reportId);
              const isNew = signal.isNew && !viewedSignalKeys.current.has(signal.id);
              const signalTriage = signal.recommendation.kind === 'operational_signal'
                ? triageLabel(signal.recommendation.level as Assessment['triageLevel'])
                : 'Sinal comparativo';
              return <article key={signal.id} className={`risk-signal-card ${isNew ? 'risk-signal-card--new' : ''}`} data-risk-signal-key={`risk:${signal.reportId}:${signal.factorKey}`} style={isNew ? { '--insert-index': index } as React.CSSProperties : undefined}>
                <div className="risk-signal-card-heading"><span className={`risk-signal-priority risk-signal-priority--${signal.urgencyRank}`}>{signalTriage}</span>{signal.recommendation.score != null && <span className="risk-signal-score">Média {signal.recommendation.score.toFixed(2)} / 5</span>}{isNew && <span className="risk-signal-new">Novo</span>}</div>
                <h3>{signal.factorLabel}</h3>
                <button type="button" className="risk-source-link" onClick={() => onNavigateToResults?.(signal.reportId)}>{report ? `${report.title} · ${report.cycle}` : 'Ver resultado da pesquisa'} <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /></button>
                <p>{signal.recommendation.reason}</p>
                {signal.recommendation.basis && <p className="risk-signal-basis">Base: {signal.recommendation.basis}</p>}
                <div className="risk-signal-suggestion"><strong>Sugestão inicial</strong><span>{signal.recommendation.suggestedAction}</span></div>
                <div className="risk-signal-controls">
                  <button type="button" className="btn btn-primary btn-sm" disabled={isViewer || signalBusyId === signal.id} onClick={() => handleSignalDecision(signal, 'adopt')}>Aprovar recomendação</button>
                  {signalDismissId === signal.id ? <><label className="sr-only" htmlFor={`signal-reason-${signal.id}`}>Motivo para descartar</label><select id={`signal-reason-${signal.id}`} className="form-select form-select--sm" value={signalDismissReason} onChange={(event) => setSignalDismissReason(event.target.value)}><option value="already_addressed">Já foi tratado</option><option value="not_applicable">Não se aplica</option><option value="duplicate">Sinal duplicado</option><option value="no_measure_needed">Não exige medida</option></select><button type="button" className="btn btn-secondary btn-sm" disabled={signalBusyId === signal.id} onClick={() => handleSignalDecision(signal, 'dismiss')}>Confirmar descarte</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setSignalDismissId(null)}>Cancelar</button></> : <button type="button" className="btn btn-ghost btn-sm" disabled={isViewer || signalBusyId === signal.id} onClick={() => setSignalDismissId(signal.id)}>Descartar</button>}
                </div>
              </article>;
            })}
          </div>
        </section>
      )}

      <section className="risk-overview" aria-label="Resumo de avaliações de risco">
        <div className="risk-overview-stats">
          <div className="risk-stat"><span>Sinais para revisar</span><strong>{riskSignals.length}</strong></div>
          <div className="risk-stat"><span>Avaliações em andamento</span><strong>{assessments.filter((a) => a.status === 'investigating').length}</strong></div>
          <div className="risk-stat"><span>Medidas abertas</span><strong>{actions.filter((action) => ['planned', 'in_progress', 'implemented'].includes(action.status)).length}</strong></div>
        </div>
        <p className="risk-overview-note">Quando o método permite, a plataforma sugere uma faixa preventiva; outros resultados aparecem como sinais comparativos. A prioridade técnica considera o contexto.</p>
      </section>

      {/* ── Filtros de status ──────────────────────────────────────────── */}
      <div className="filter-tabs" role="tablist">
        {(['all', 'investigating', 'evaluated', 'controlled', 'dismissed', 'resolved'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={filterStatus === s}
            className={`filter-tab ${filterStatus === s ? 'active filter-tab--active' : ''}`}
            onClick={() => setFilterStatus(s)}
          >
            {{ all: 'Ativos', investigating: 'Em investigação', evaluated: 'Avaliados', controlled: 'Risco controlado', dismissed: 'Dispensados', resolved: 'Encerrados pelo ciclo' }[s]}
            <span className="filter-tab-count">
              {s === 'all' ? assessments.filter((a) => a.status !== 'resolved').length : assessments.filter((a) => a.status === s).length}
            </span>
          </button>
        ))}
      </div>

      <div className="risk-list-tools">
        <div><h2 className="risk-list-title">Avaliações</h2><p className="risk-list-subtitle">Pesquise por risco, grupo ou pesquisa de origem.</p><label className="risk-search"><i className="fa-solid fa-magnifying-glass" aria-hidden="true" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar risco, grupo ou pesquisa" aria-label="Buscar risco, grupo ou pesquisa de origem" /></label></div>
        <span className="text-sm color-text-muted">{visibleAssessments.length} de {filtered.length} achado(s)</span>
      </div>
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
            const suggestedTriage = triageLabel(a.triageLevel);
            const sourceReport = reports.find((report) => report.id === a.reportId);
            const cycleReport = a.cycleReview ? reports.find((report) => report.id === a.cycleReview?.reportId) : null;
            const linkedActions = actions.filter((action) => action.assessmentId === a.id);
            const nextAction = linkedActions.find((action) => ['planned', 'in_progress', 'implemented'].includes(action.status)) || linkedActions[0];
            return (
              <article
                key={a.id}
                className="assessment-card"
                data-risk-update-id={a.cycleReview ? a.id : undefined}
              >
                <div className="assessment-card-header">
                  <span className={level ? RISK_LEVEL_CSS[level] : 'status-pill status-pill--pending'}>
                    {a.priorityLabel || (level ? RISK_LEVEL_LABELS[level] : suggestedTriage ? `${suggestedTriage} · sistema` : 'A classificar')}
                  </span>
                  <span className={`status-pill status-pill--${a.status}`}>
                    {a.autoEvaluated ? 'Prioridade automática' : a.status === 'investigating' ? 'Em investigação' : a.status === 'evaluated' ? 'Avaliado' : a.status === 'controlled' ? 'Risco controlado' : a.status === 'dismissed' ? 'Dispensado' : 'Encerrado pelo ciclo'}
                  </span>
                </div>
                <h3 className="assessment-title">{a.title}</h3>
                {a.cycleReview && (
                  <div className={`risk-cycle-update risk-cycle-update--${a.cycleReview.outcome}`}>
                    <strong>{a.cycleReview.outcome === 'disappeared' ? 'Sinal não reapareceu' : a.cycleReview.outcome === 'improved' ? 'Melhora no último ciclo' : a.cycleReview.outcome === 'worsened' ? 'Piora no último ciclo' : 'Sem mudança no último ciclo'}</strong>
                    <span>{a.cycleReview.previousScore.toFixed(2)} → {a.cycleReview.score.toFixed(2)} · pesquisa comparável</span>
                    {a.cycleReview.outcome === 'improved' && <span>{a.cycleReview.signalPresent ? 'O sinal ainda requer acompanhamento.' : 'Melhora observada; mantido até atingir o limite de encerramento automático.'}</span>}
                    {cycleReport && <button type="button" className="risk-source-link" onClick={() => onNavigateToResults?.(cycleReport.id)}>{cycleReport.title} · {cycleReport.cycle}</button>}
                  </div>
                )}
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
                <div className="assessment-score">{hasMatrixScore ? <><span>Prioridade técnica informada</span><strong>{score} de 25 · {level ? RISK_LEVEL_LABELS[level] : ''}</strong></> : (a.priorityLabel || suggestedTriage) ? <><span>Prioridade do sistema</span><strong>{a.priorityLabel || suggestedTriage}{a.triageScore != null ? ` · resultado ${a.triageScore.toFixed(2)} / 5` : ''}</strong><span className="text-muted">{a.priorityBasis || 'Estimativa preventiva a partir do resultado agregado.'}</span></> : <><span>Próxima etapa</span><strong>Definir na avaliação</strong></>}<button type="button" className="risk-card-open risk-card-open-button" onClick={() => { setSelected(a); setError(null); }} aria-label={`Abrir detalhes de ${a.title}`}>Abrir detalhes <i className="fa-solid fa-arrow-right" aria-hidden="true" /></button></div>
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

              {/* Prioridade técnica: duas escolhas simples, sem tabela 5×5 */}
              <div className="form-group form-group--full">
                <p className="form-label">Prioridade técnica — opcional nesta etapa</p>
                <p className="form-hint mb-2">Informe os dois fatores se já tiver contexto suficiente. A pontuação é calculada automaticamente.</p>
                <div className="risk-priority-inputs">
                   <label className="form-group"><span className="form-label">Severidade</span><select className="form-select" value={form.severity ?? ''} onChange={(event) => setField('severity', event.target.value ? Number(event.target.value) : null)}><option value="">Selecione</option><option value="1">1 · Muito baixa</option><option value="2">2 · Baixa</option><option value="3">3 · Moderada</option><option value="4">4 · Alta</option><option value="5">5 · Muito alta</option></select><small className="risk-priority-help">Qual seria o impacto se persistir?</small></label>
                   <label className="form-group"><span className="form-label">Probabilidade</span><select className="form-select" value={form.probability ?? ''} onChange={(event) => setField('probability', event.target.value ? Number(event.target.value) : null)}><option value="">Selecione</option><option value="1">1 · Muito baixa</option><option value="2">2 · Baixa</option><option value="3">3 · Moderada</option><option value="4">4 · Alta</option><option value="5">5 · Muito alta</option></select><small className="risk-priority-help">Com que frequência a equipe está exposta?</small></label>
                  <div className="risk-priority-result"><span>Resultado</span><strong>{riskScore != null ? `${riskScore} / 25 · ${riskLevel ? RISK_LEVEL_LABELS[riskLevel] : ''}` : 'Aguardando seleção'}</strong></div>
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
          <div className={`modal-panel modal-panel--lg risk-detail-panel risk-detail-panel--${detailTone}`}>
            <div className={`modal-header risk-detail-header risk-detail-header--${detailTone}`}>
              <div className="risk-detail-header-main">
                <div className="risk-detail-eyebrow">
                  <span className={`risk-detail-indicator risk-detail-indicator--${detailTone}`}><i className={`fa-solid ${detailTone === 'critical' || detailTone === 'high' ? 'fa-triangle-exclamation' : detailTone === 'medium' ? 'fa-circle-exclamation' : 'fa-chart-line'}`} aria-hidden="true" />{detailMatrixLevel ? `${detailStatusLabel} · ${selected.riskScore ?? Number(selected.severity) * Number(selected.probability)}/25` : detailStatusLabel}</span>
                  <span className={`status-pill status-pill--${selected.status}`}>
                    {{ investigating: 'Em investigação', evaluated: 'Avaliado', controlled: 'Risco controlado', dismissed: 'Dispensado', resolved: 'Encerrado pelo ciclo' }[selected.status]}
                  </span>
                </div>
                <h2 className="modal-title">{selected.title.replace(/^Avaliar:\s*/i, '')}</h2>
                <p className="risk-detail-subtitle">{selected.groupExposed ? `${selected.groupExposed} · ` : ''}{detailReport?.cycle || 'Resultado do ciclo'}</p>
                <button type="button" className="risk-detail-source" onClick={() => onNavigateToResults?.(selected.reportId)}>
                  <i className="fa-solid fa-chart-column" aria-hidden="true" />
                  Ver resultado da pesquisa
                  <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                </button>
              </div>
              <button className="modal-close" onClick={() => { setSelected(null); setError(null); }} aria-label="Fechar">
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>

            <div className="modal-body risk-detail-content">
              {detailSummary && (
                <section className="risk-detail-summary">
                  <span>O que chamou atenção</span>
                  <p>{detailSummary}</p>
                </section>
              )}
              {detailActionTitle && (
                <section className="risk-next-step">
                  <div><span>Próxima ação</span><h3>{detailActionTitle}</h3></div>
                  {detailActionDescription && <p>{detailActionDescription}</p>}
                  {selected.status === 'evaluated' && !isViewer && <button type="button" className="btn btn-primary btn-sm" onClick={() => {
                    setActionForm({ title: detailActionTitle.slice(0, 160), description: detailActionDescription || detailActionTitle, instructions: '', ownerUserId: '', dueDate: '', reviewDate: '', successCriteria: `Acompanhar a evolução de ${factorLabel(selected.factor)} no próximo ciclo comparável.`, evaluationMode: 'automatic_threshold', priority: 'medium' });
                    setShowActionForm(true);
                    setError(null);
                  }}><i className="fa-solid fa-plus" aria-hidden="true" /> Criar plano de ação</button>}
                </section>
              )}
              <details className="risk-detail-more">
                <summary>Conferir base e registros (opcional)</summary>
              {detailRecommendation?.basis && <p className="risk-detail-method-note">{detailRecommendation.basis}{detailRecommendation.contextNote ? ` ${detailRecommendation.contextNote}` : ''}</p>}
              {detailRecommendation?.informationNeeded && <p className="risk-detail-method-note"><strong>Para confirmar:</strong> {detailRecommendation.informationNeeded}</p>}
              {(selected.priorityLabel || selected.triageLevel) ? (
                <div className="detail-row detail-row--full risk-triage-detail">
                  <span className="detail-label">Prioridade definida pelo sistema</span>
                  <p className="detail-text"><strong>{selected.priorityLabel || triageLabel(selected.triageLevel)}</strong>{selected.triageScore != null ? ` · resultado ${selected.triageScore.toFixed(2)} / 5` : ''}</p>
                  <details className="risk-detail-method">
                    <summary>Como foi definida</summary>
                    <p>{selected.priorityBasis || selected.triageBasis || 'O sistema considera o resultado agregado, o comportamento do instrumento e a comparação disponível neste ciclo.'}</p>
                    {selected.context && <p>{selected.context}</p>}
                  </details>
                </div>
              ) : selected.severity != null && selected.probability != null ? (
                <div className="detail-row">
                  <span className="detail-label">Prioridade técnica registrada</span>
                  <p className="detail-text"><strong>{selected.riskScore ?? (Number(selected.severity) * Number(selected.probability))} de 25</strong> · Severidade {selected.severity} × Probabilidade {selected.probability}</p>
                </div>
              ) : null}
              {selected.groupExposed && (
                <div className="detail-row">
                  <span className="detail-label">Quem pode estar exposto</span>
                  <p className="detail-text">{selected.groupExposed}</p>
                </div>
              )}
              {selected.status === 'investigating' && !isViewer && !selected.triageLevel ? (
                <div className="detail-row detail-row--full">
                  <label className="detail-label" htmlFor="risk-observation">O que foi observado?</label>
                  <textarea id="risk-observation" className="form-textarea" rows={3} placeholder="Resuma o resultado ou a condição de trabalho que precisa ser analisada." value={selected.context || ''} onChange={(event) => setSelected({ ...selected, context: event.target.value })} />
                </div>
              ) : null}
              {detailAverage != null && (
                <div className="detail-row detail-row--full">
                  <span className="detail-label">Resultado do fator</span>
                  <p className="detail-text">{detailAverage.toFixed(2)} / 5{detailFactor?.levelLabel ? ` · ${detailFactor.levelLabel}` : ''}</p>
                  {detailFactor?.n != null && <small>{detailFactor.n} respostas válidas</small>}
                  {detailTrendLabel && detailFactor?.previousAverage != null && <small>{detailTrendLabel}: {detailFactor.previousAverage.toFixed(2)} para {detailAverage?.toFixed(2)}</small>}
                </div>
              )}
              <RiskEvidencePanel
                key={selected.id}
                assessmentId={selected.id}
                surveyId={reports.find((report) => report.id === selected.reportId)?.surveyId}
                sourceTitle={reports.find((report) => report.id === selected.reportId)?.title || 'Resultado do ciclo vinculado'}
                cycle={reports.find((report) => report.id === selected.reportId)?.cycle}
                role={role}
                usedEvidenceIds={detailRecommendation?.evidenceIdsUsed}
                onSaved={() => setDetailEvidenceRevision((revision) => revision + 1)}
              />
              {selected.existingMeasures && (
                <details className="detail-row detail-row--full detail-disclosure">
                  <summary className="detail-label">Detalhes técnicos</summary>
                  <p className="detail-text">Controles existentes: {selected.existingMeasures}</p>
                </details>
              )}
              {(selected.hazard || selected.consequence) && (
                <div className="detail-row detail-row--full risk-impact-summary">
                  <span className="detail-label">Situação e possível impacto</span>
                  {selected.hazard && <p className="detail-text"><strong>Fator:</strong> {selected.hazard}</p>}
                  {selected.consequence && <p className="detail-text"><strong>Impacto:</strong> {selected.consequence}</p>}
                </div>
              )}

              {/* Decisão técnica — 4ª camada */}
              {selected.status === 'investigating' && !isViewer && !selected.triageLevel && (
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
              {['evaluated', 'controlled', 'resolved'].includes(selected.status) && selected.decision && (
                <div className="detail-row detail-row--full">
                  <span className="detail-label">Decisão técnica</span>
                  <p className="detail-text">{selected.decision}</p>
                </div>
              )}
              </details>

              {detailActions.length > 0 && <div className="detail-row detail-row--full">
                <div className="risk-actions-heading">
                  <div>
                    <span className="detail-label">Plano de ação</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {onNavigateToActions && (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={onNavigateToActions}>
                        Ver no Plano de Ação →
                      </button>
                    )}
                  </div>
                </div>
                <div className="risk-linked-actions">{detailActions.map((action) => (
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
                ))}</div>
              </div>}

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
                  aria-label="Aplicar prioridade sugerida pelo sistema"
                >
                  {evaluating
                    ? <><i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden="true" />Validando…</>
                    : <><i className="fa-solid fa-circle-check mr-2" aria-hidden="true" />Aplicar prioridade sugerida</>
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
