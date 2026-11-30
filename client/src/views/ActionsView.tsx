import React, { useEffect, useState } from 'react';
import { get, post, put } from '../core/api';
import { GuidedEmptyState } from '../components/GuidedEmptyState';
import type { Action5W2H } from '../../../types';

interface ActionsViewProps {
  onOpenCreate?: () => void;
}

export const ActionsView: React.FC<ActionsViewProps> = () => {
  const [actions, setActions] = useState<Action5W2H[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal de criação (wizard em etapas 5W2H)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [what, setWhat] = useState('');
  const [why, setWhy] = useState('');
  const [where, setWhere] = useState('Geral / Toda a Empresa');
  const [who, setWho] = useState('');
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [how, setHow] = useState('');
  const [controlHierarchy, setControlHierarchy] = useState<
    'eliminacao' | 'substituicao' | 'engenharia_coletiva' | 'administrativa' | 'individual'
  >('administrativa');
  const [efficacyCriteria, setEfficacyCriteria] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal de Evidência
  const [evidenceAction, setEvidenceAction] = useState<Action5W2H | null>(null);
  const [evidenceDesc, setEvidenceDesc] = useState('');

  // Modal de Aferição de Eficácia
  const [efficacyAction, setEfficacyAction] = useState<Action5W2H | null>(null);
  const [efficacyResult, setEfficacyResult] = useState<'effective' | 'ineffective'>('effective');
  const [efficacyNotes, setEfficacyNotes] = useState('');

  const loadActions = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await get<{ actions?: Action5W2H[] }>('/management/workspace');
      if (res?.actions && Array.isArray(res.actions)) {
        setActions(res.actions);
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar planos de ação.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActions();
  }, []);

  const handleCreateAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !what.trim() || !who.trim()) {
      setError('Preencha os campos obrigatórios (Título, O quê, Quem).');
      return;
    }
    const today = new Date().toISOString().split('T')[0];
    if (dueDate < today) {
      setError('O prazo final não pode ser uma data passada.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      await post('/management/actions', {
        title: title.trim(),
        what: what.trim(),
        why: why.trim() || 'Prevenção de riscos psicossociais e conformidade NR-1',
        where: where.trim(),
        who: who.trim(),
        when: dueDate,
        dueDate,
        how: how.trim(),
        controlHierarchy,
        efficacyCriteria:
          efficacyCriteria.trim() || 'Acompanhamento no ciclo subsequente de escuta ativa',
        status: 'planned',
      });

      setSuccessMsg('Plano de ação cadastrado com sucesso!');
      setTimeout(() => setSuccessMsg(null), 4000);
      setIsModalOpen(false);
      resetForm();
      await loadActions();
    } catch (err: any) {
      setError(err?.message || 'Erro ao criar plano de ação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (action: Action5W2H, newStatus: Action5W2H['status']) => {
    try {
      setError(null);
      await put(`/management/actions/${action.id}`, {
        ...action,
        status: newStatus,
        version: action.version,
      });
      await loadActions();
    } catch (err: any) {
      setError(err?.message || 'Erro ao atualizar status da ação.');
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidenceAction || !evidenceDesc.trim()) return;

    try {
      setSubmitting(true);
      setError(null);
      await post(`/management/actions/${evidenceAction.id}/evidence`, {
        description: evidenceDesc.trim(),
        version: evidenceAction.version,
      });

      setSuccessMsg('Evidência anexada com sucesso!');
      setTimeout(() => setSuccessMsg(null), 4000);
      setEvidenceAction(null);
      setEvidenceDesc('');
      await loadActions();
    } catch (err: any) {
      setError(err?.message || 'Erro ao anexar evidência.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordEfficacy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!efficacyAction) return;

    try {
      setSubmitting(true);
      setError(null);
      await post(`/management/actions/${efficacyAction.id}/measurement`, {
        status: efficacyResult,
        notes: efficacyNotes.trim(),
        version: efficacyAction.version,
      });

      setSuccessMsg(`Aferição registrada: ação marcada como ${efficacyResult === 'effective' ? 'Eficaz' : 'Ineficaz'}!`);
      setTimeout(() => setSuccessMsg(null), 4000);
      setEfficacyAction(null);
      setEfficacyNotes('');
      await loadActions();
    } catch (err: any) {
      setError(err?.message || 'Erro ao registrar aferição de eficácia.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setWizardStep(1);
    setStepError(null);
    setTitle('');
    setWhat('');
    setWhy('');
    setWhere('Geral / Toda a Empresa');
    setWho('');
    setDueDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
    setHow('');
    setControlHierarchy('administrativa');
    setEfficacyCriteria('');
  };

  const WIZARD_STEPS = [
    { step: 1, key: 'what', label: 'O quê?', badge: 'What' },
    { step: 2, key: 'why', label: 'Por quê?', badge: 'Why' },
    { step: 3, key: 'where', label: 'Onde?', badge: 'Where' },
    { step: 4, key: 'who', label: 'Quem?', badge: 'Who' },
    { step: 5, key: 'when', label: 'Quando?', badge: 'When' },
    { step: 6, key: 'how', label: 'Como & NR-1', badge: 'How' },
  ];

  const validateStep = (step: number): boolean => {
    setStepError(null);
    if (step === 1) {
      if (!title.trim()) {
        setStepError('Informe o título da ação preventiva.');
        return false;
      }
      if (!what.trim()) {
        setStepError('Descreva o que será implementado.');
        return false;
      }
    }
    if (step === 4 && !who.trim()) {
      setStepError('Informe quem será o responsável pela execução.');
      return false;
    }
    if (step === 5) {
      const today = new Date().toISOString().split('T')[0];
      if (!dueDate) {
        setStepError('Defina o prazo final da ação.');
        return false;
      }
      if (dueDate < today) {
        setStepError('O prazo final não pode ser uma data passada.');
        return false;
      }
    }
    return true;
  };

  const handleNextStep = () => {
    if (!validateStep(wizardStep)) return;
    setWizardStep((prev) => Math.min(WIZARD_STEPS.length, prev + 1));
  };

  const handlePrevStep = () => {
    setStepError(null);
    setWizardStep((prev) => Math.max(1, prev - 1));
  };

  const columns = [
    { id: 'planned', label: '1. Planejadas', icon: 'fa-regular fa-clock', color: 'badge-neutral' },
    { id: 'in_progress', label: '2. Em Execução', icon: 'fa-solid fa-person-digging', color: 'badge-primary' },
    { id: 'implemented', label: '3. Implantadas (Aferir)', icon: 'fa-solid fa-clipboard-check', color: 'badge-warning' },
    { id: 'effective', label: '4. Concluídas & Eficazes', icon: 'fa-solid fa-circle-check', color: 'badge-success' },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Planos de Ação</h1>
          <p className="page-subtitle">
            Acompanhamento de medidas preventivas, responsáveis, prazos e eficácia.
          </p>
        </div>
        <button
          type="button"
          data-tour="new-action"
          className="btn btn-primary btn-sm"
          onClick={() => {
            resetForm();
            setIsModalOpen(true);
          }}
        >
          <i className="fa-solid fa-plus mr-1" aria-hidden="true" /> Nova Ação
        </button>
      </div>

      {error && (
        <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="alert alert-success text-xs p-3 rounded-lg flex items-center gap-2">
          <i className="fa-solid fa-circle-check" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Kanban Board */}
      {loading ? (
        <div className="kanban-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-96 rounded-xl" />
          ))}
        </div>
      ) : actions.length === 0 ? (
        <GuidedEmptyState
          icon="fa-list-check"
          title="Nenhuma medida no Plano de Ação 5W2H"
          description="Transforme achados de risco e hipóteses do diagnóstico em planos de ação rastreáveis com responsável, prazo e verificação de eficácia."
          hint="Mova os cards entre as etapas, anexe evidências e registre a eficácia para o dossiê NR-1."
          primaryAction={{
            label: 'Criar Primeira Ação 5W2H',
            icon: 'fa-plus',
            onClick: () => setIsModalOpen(true),
          }}
        />
      ) : (
        <div className="kanban-grid">
          {columns.map((col) => {
            const colActions = actions.filter((a) => {
              if (col.id === 'effective') return a.status === 'effective';
              return a.status === col.id;
            });

            return (
              <div key={col.id} className="kanban-column">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-border">
                  <div className="flex items-center gap-2 font-semibold text-xs color-text-primary">
                    <i className={col.icon} aria-hidden="true" />
                    <span>{col.label}</span>
                  </div>
                  <span className={`badge ${col.color} text-[10px]`}>{colActions.length}</span>
                </div>

                <div className="space-y-3 flex-1 overflow-y-auto">
                  {colActions.length === 0 ? (
                    <div className="kanban-empty">
                      Nenhuma medida nesta etapa
                    </div>
                  ) : (
                    colActions.map((action) => (
                      <div
                        key={action.id}
                        className="card p-3 bg-surface border border-border shadow-xs hover:border-border-strong transition-all space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="badge badge-neutral text-[9px] uppercase tracking-wider">
                            {action.controlHierarchy || 'administrativa'}
                          </span>
                          {action.dueDate && (
                            <span className="text-[10px] color-text-muted">
                              <i className="fa-regular fa-calendar mr-1" aria-hidden="true" />
                              {new Date(action.dueDate).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                        </div>

                        <h4 className="font-semibold text-xs color-text-primary leading-tight m-0">{action.title}</h4>
                        <p className="text-[11px] color-text-secondary m-0 line-clamp-2">{action.what}</p>

                        <div className="text-[10px] color-text-muted pt-1 border-t border-border flex items-center justify-between">
                          <span>
                            <i className="fa-solid fa-user-tie mr-1" aria-hidden="true" />
                            {action.who}
                          </span>
                          {action.evidences && action.evidences.length > 0 && (
                            <span className="badge badge-neutral text-[9px]">
                              <i className="fa-solid fa-paperclip mr-1" aria-hidden="true" />
                              {action.evidences.length}
                            </span>
                          )}
                        </div>

                        {/* Ações contextuais de transição de fase */}
                        <div className="pt-2 flex flex-wrap items-center gap-1">
                          {col.id === 'planned' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-xs w-full"
                              onClick={() => handleUpdateStatus(action, 'in_progress')}
                            >
                              Iniciar Execução →
                            </button>
                          )}
                          {col.id === 'in_progress' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs flex-1"
                                onClick={() => setEvidenceAction(action)}
                              >
                                + Evidência
                              </button>
                              <button
                                type="button"
                                className="btn btn-warning btn-xs flex-1"
                                onClick={() => handleUpdateStatus(action, 'implemented')}
                              >
                                Concluir Implantação
                              </button>
                            </>
                          )}
                          {col.id === 'implemented' && (
                            <button
                              type="button"
                              className="btn btn-success btn-xs w-full"
                              onClick={() => setEfficacyAction(action)}
                            >
                              <i className="fa-solid fa-check-double mr-1" aria-hidden="true" /> Aferir Eficácia
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 5W2H de Criação de Ação em Etapas */}
      {isModalOpen && (
        <div className="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="action-wizard-title">
          <div className="dialog-box max-w-2xl max-h-[90vh] flex flex-col">
            <div className="dialog-header">
              <div>
                <h2 id="action-wizard-title" className="dialog-title">
                  Cadastrar Medida Preventiva (5W2H)
                </h2>
                <p className="text-xs color-text-secondary m-0 mt-0.5">
                  Etapa {wizardStep} de {WIZARD_STEPS.length} — {WIZARD_STEPS[wizardStep - 1].label} ({WIZARD_STEPS[wizardStep - 1].badge})
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => {
                  setIsModalOpen(false);
                  resetForm();
                }}
                aria-label="Fechar modal"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>

            {/* Indicador de Progresso das Etapas */}
            <div className="px-6 pt-4 pb-2 border-b border-border bg-surface-subtle">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                {WIZARD_STEPS.map((item) => {
                  const isActive = item.step === wizardStep;
                  const isCompleted = item.step < wizardStep;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => {
                        if (item.step < wizardStep) {
                          setStepError(null);
                          setWizardStep(item.step);
                        }
                      }}
                      disabled={item.step > wizardStep}
                      className={`flex-1 py-1 px-2 rounded-md text-xs font-medium transition-all text-center truncate ${
                        isActive
                          ? 'bg-primary text-white shadow-xs'
                          : isCompleted
                          ? 'bg-primary-subtle text-primary cursor-pointer'
                          : 'bg-surface color-text-muted opacity-70 cursor-default'
                      }`}
                      title={`${item.step}. ${item.label}`}
                    >
                      <span className="font-bold mr-1">{item.step}.</span>
                      <span className="hidden sm:inline">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="w-full bg-border rounded-full overflow-hidden" style={{ height: 6 }}>
                <div
                  className="bg-primary transition-all duration-300"
                  style={{ height: '100%', width: `${(wizardStep / WIZARD_STEPS.length) * 100}%` }}
                />
              </div>
            </div>

            <form
              onSubmit={(e) => {
                if (wizardStep < WIZARD_STEPS.length) {
                  e.preventDefault();
                  handleNextStep();
                  return;
                }
                void handleCreateAction(e);
              }}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="dialog-body space-y-4">
                {stepError && (
                  <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
                    <i className="fa-solid fa-triangle-exclamation flex-shrink-0" aria-hidden="true" />
                    <span>{stepError}</span>
                  </div>
                )}

                {wizardStep === 1 && (
                  <div key="step-1" className="space-y-4 animate-fade-up">
                    <div>
                      <span className="eyebrow">Etapa 1 · O quê? (What)</span>
                      <h3 className="section-title">Qual medida preventiva será implementada?</h3>
                      <p className="section-desc">
                        Defina um título objetivo e descreva exatamente o que será feito.
                      </p>
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        Título da Ação <span className="required">*</span>
                      </label>
                      <input
                        type="text"
                        className="input w-full"
                        placeholder="Ex: Treinamento em Gestão Humanizada e Prevenção ao Estresse"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        O quê? (What) — Descrição detalhada <span className="required">*</span>
                      </label>
                      <textarea
                        className="input form-textarea w-full"
                        rows={4}
                        placeholder="Qual medida concreta será implementada para mitigar ou eliminar o risco..."
                        value={what}
                        onChange={(e) => setWhat(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {wizardStep === 2 && (
                  <div key="step-2" className="space-y-4 animate-fade-up">
                    <div>
                      <span className="eyebrow">Etapa 2 · Por quê? (Why)</span>
                      <h3 className="section-title">Qual a justificativa técnica desta ação?</h3>
                      <p className="section-desc">
                        Vincule a medida ao achado da matriz 5×5, hipótese diagnóstica ou exigência da NR-1.
                      </p>
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        Por quê? (Why) — Justificativa técnica
                      </label>
                      <textarea
                        className="input form-textarea w-full"
                        rows={5}
                        placeholder="Motivação e vínculo com o fator de risco identificado (opcional — se vazio, será preenchido com justificativa padrão NR-1)..."
                        value={why}
                        onChange={(e) => setWhy(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {wizardStep === 3 && (
                  <div key="step-3" className="space-y-4 animate-fade-up">
                    <div>
                      <span className="eyebrow">Etapa 3 · Onde? (Where)</span>
                      <h3 className="section-title">Onde a medida será aplicada?</h3>
                      <p className="section-desc">
                        Indique o setor, unidade, turno ou Grupo Homogêneo de Exposição (GHE).
                      </p>
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        Onde? (Where) — Local / Setor / GHE
                      </label>
                      <input
                        type="text"
                        className="input w-full"
                        placeholder="Ex: Operações / Logística — Turno Tarde"
                        value={where}
                        onChange={(e) => setWhere(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {wizardStep === 4 && (
                  <div key="step-4" className="space-y-4 animate-fade-up">
                    <div>
                      <span className="eyebrow">Etapa 4 · Quem? (Who)</span>
                      <h3 className="section-title">Quem é o responsável pela execução?</h3>
                      <p className="section-desc">
                        Defina a pessoa ou área que responderá pela entrega desta medida.
                      </p>
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        Quem? (Who) — Responsável <span className="required">*</span>
                      </label>
                      <input
                        type="text"
                        className="input w-full"
                        placeholder="Ex: Ana Clara (RH) / Carlos (SST)"
                        value={who}
                        onChange={(e) => setWho(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {wizardStep === 5 && (
                  <div key="step-5" className="space-y-4 animate-fade-up">
                    <div>
                      <span className="eyebrow">Etapa 5 · Quando? (When)</span>
                      <h3 className="section-title">Qual é o prazo limite para conclusão?</h3>
                      <p className="section-desc">
                        Estabeleça a data prevista para que a medida esteja implantada.
                      </p>
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        Quando? (When) — Prazo final <span className="required">*</span>
                      </label>
                      <input
                        type="date"
                        className="input w-full"
                        value={dueDate}
                        min={new Date().toISOString().split('T')[0]}
                        onChange={(e) => setDueDate(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {wizardStep === 6 && (
                  <div key="step-6" className="space-y-4 animate-fade-up">
                    <div>
                      <span className="eyebrow">Etapa 6 · Como? (How) &amp; Controle NR-1</span>
                      <h3 className="section-title">Como será executada e como aferir a eficácia?</h3>
                      <p className="section-desc">
                        Detalhe o método de implementação, a hierarquia de controle e o critério de verificação.
                      </p>
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1">
                        Como? (How) — Método / Passo a passo
                      </label>
                      <textarea
                        className="input form-textarea w-full"
                        rows={3}
                        placeholder="Descreva as etapas práticas, recursos necessários ou metodologia..."
                        value={how}
                        onChange={(e) => setHow(e.target.value)}
                        autoFocus
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="label text-xs font-semibold block mb-1">
                          Hierarquia de Controle (NR-1.5.5)
                        </label>
                        <select
                          className="input w-full"
                          value={controlHierarchy}
                          onChange={(e: any) => setControlHierarchy(e.target.value)}
                        >
                          <option value="eliminacao">1. Eliminação do fator</option>
                          <option value="substituicao">2. Substituição do processo</option>
                          <option value="engenharia_coletiva">3. Proteção coletiva / ambiente</option>
                          <option value="administrativa">4. Medida administrativa / organizacional</option>
                          <option value="individual">5. Medida de suporte individual</option>
                        </select>
                      </div>
                      <div>
                        <label className="label text-xs font-semibold block mb-1">
                          Critério de Aferição da Eficácia
                        </label>
                        <input
                          type="text"
                          className="input w-full"
                          placeholder="Ex: Redução de 20% nas queixas no ciclo seguinte"
                          value={efficacyCriteria}
                          onChange={(e) => setEfficacyCriteria(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="dialog-footer justify-between">
                <div>
                  {wizardStep === 1 ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setIsModalOpen(false);
                        resetForm();
                      }}
                    >
                      Cancelar
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handlePrevStep}
                      disabled={submitting}
                    >
                      <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {wizardStep < WIZARD_STEPS.length ? (
                    <button type="submit" className="btn btn-primary btn-sm">
                      Próximo <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" />
                    </button>
                  ) : (
                    <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                      <i className={`fa-solid ${submitting ? 'fa-spinner fa-spin' : 'fa-check'} mr-1`} aria-hidden="true" />
                      {submitting ? 'Salvando...' : 'Salvar Plano de Ação'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Anexar Evidência */}
      {evidenceAction && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header pb-2 border-b border-border">
              <h3 className="dialog-title text-sm font-bold text-primary m-0">Registrar Evidência de Cumprimento</h3>
              <p className="text-[11px] color-text-muted mt-1">{evidenceAction.title}</p>
            </div>
            <form onSubmit={handleAddEvidence} className="dialog-body space-y-3 pt-3">
              <div>
                <label className="label text-xs font-semibold block mb-1">Descrição da Evidência *</label>
                <textarea
                  className="input w-full text-xs"
                  rows={3}
                  placeholder="Ex: Ata de reunião realizada em 15/11, lista de presença com 24 colaboradores participantes e cronograma de pausas implementado."
                  value={evidenceDesc}
                  onChange={(e) => setEvidenceDesc(e.target.value)}
                  required
                />
              </div>
              <div className="dialog-footer flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => setEvidenceAction(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-xs" disabled={submitting}>
                  {submitting ? 'Salvando...' : 'Salvar Evidência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Aferição de Eficácia */}
      {efficacyAction && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header pb-2 border-b border-border">
              <h3 className="dialog-title text-sm font-bold text-primary m-0">Aferição de Eficácia (NR-1.5.5)</h3>
              <p className="text-[11px] color-text-muted mt-1">{efficacyAction.title}</p>
            </div>
            <form onSubmit={handleRecordEfficacy} className="dialog-body space-y-3 pt-3">
              <div>
                <label className="label text-xs font-semibold block mb-1">Resultado da Aferição *</label>
                <div className="efficacy-toggle-group">
                  <button
                    type="button"
                    className={`efficacy-option-btn ${efficacyResult === 'effective' ? 'selected-effective' : ''}`}
                    onClick={() => setEfficacyResult('effective')}
                  >
                    <i className="fa-solid fa-circle-check mr-1" aria-hidden="true" /> Eficaz
                  </button>
                  <button
                    type="button"
                    className={`efficacy-option-btn ${efficacyResult === 'ineffective' ? 'selected-ineffective' : ''}`}
                    onClick={() => setEfficacyResult('ineffective')}
                  >
                    <i className="fa-solid fa-circle-xmark mr-1" aria-hidden="true" /> Ineficaz / Ajustar
                  </button>
                </div>
              </div>
              <div>
                <label className="label text-xs font-semibold block mb-1">Parecer Técnico / Notas</label>
                <textarea
                  className="input w-full text-xs"
                  rows={3}
                  placeholder="Ex: Aferido no Ciclo 2 com aumento de 22% no fator de segurança psicológica e sem novos relatos de sobrecarga."
                  value={efficacyNotes}
                  onChange={(e) => setEfficacyNotes(e.target.value)}
                />
              </div>
              <div className="dialog-footer flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => setEfficacyAction(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-xs" disabled={submitting}>
                  {submitting ? 'Gravando...' : 'Confirmar Aferição'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
