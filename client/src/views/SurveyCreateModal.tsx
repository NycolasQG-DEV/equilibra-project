import React, { useEffect, useState } from 'react';
import { get, post } from '../core/api';
import type { Group } from '../../../types';

interface SurveyCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (surveyId: string) => void;
}

const CATALOG_MODELS = [
  {
    id: 'hse-indicator-pt',
    name: 'HSE — indicador de estresse (português publicado)',
    description: 'Instrumento HSE sobre condições de trabalho, com 35 itens e 7 subescalas.',
    methodologicalStatus: 'Texto publicado · sem validação brasileira',
    category: 'Instrumento público · HSE',
    warning: 'Não é adaptação brasileira validada. Consulte as fontes e limites antes de aplicar.',
    available: true,
  },
  {
    id: 'equilibra-qect',
    name: 'Questionário Equilibra de Condições de Trabalho (QECT)',
    description: '32 itens originais em 8 dimensões. Versão experimental para piloto e avaliação do instrumento.',
    methodologicalStatus: 'Experimental · em desenvolvimento',
    category: 'Método próprio · Equilibra',
    warning: 'Questionário original em desenvolvimento. Coleta bloqueada até revisão ética aplicável e preparação de fluxo seguro de pesquisa.',
    available: false,
  },
];

const DURATION_OPTIONS = [
  { days: 15, label: '15 dias', desc: 'Coleta rápida' },
  { days: 30, label: '30 dias', desc: 'Recomendado' },
  { days: 45, label: '45 dias', desc: 'Equipes em turnos' },
];

export const SurveyCreateModal: React.FC<SurveyCreateModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [title, setTitle] = useState('');
  const [cycle, setCycle] = useState(
    `Ciclo ${new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`
  );
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [durationDays, setDurationDays] = useState(30);
  const [modelId, setModelId] = useState(CATALOG_MODELS[0].id);
  const [groups, setGroups] = useState<Group[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSurveyId, setCreatedSurveyId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setTitle('');
      setCycle(`Ciclo ${new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`);
      setSelectedGroups([]);
      setDurationDays(30);
      setModelId(CATALOG_MODELS[0].id);
      setError(null);
      setCreatedSurveyId(null);
      get<Group[]>('/groups')
        .then((data) => {
          if (Array.isArray(data)) {
            setGroups(data);
            if (data.length > 0) {
              setSelectedGroups([data[0].id]);
            }
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleGroup = (groupId: string) => {
    setSelectedGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (!title.trim()) {
        setError('Informe um título para identificar esta pesquisa.');
        return;
      }
      if (!cycle.trim()) {
        setError('Informe o ciclo ou período de referência.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (selectedGroups.length === 0) {
        setError('Selecione pelo menos um setor ou GHE participante.');
        return;
      }
      const uniqueMembers = new Set(
        groups
          .filter((g) => selectedGroups.includes(g.id))
          .flatMap((g) => g.memberIds || [])
      );
      if (uniqueMembers.size === 0) {
        setError('Os setores selecionados não possuem colaboradores vinculados. Cadastre ou vincule pessoas na aba Equipe.');
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }

    let draftWasSaved = Boolean(createdSurveyId);
    try {
      setSubmitting(true);
      setError(null);

      let surveyId = createdSurveyId;
      if (!surveyId) {
        const endsAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
        const created = await post<{ id: string }>('/surveys', {
          title: title.trim(),
          cycle: cycle.trim(),
          model: selectedModel.name,
          groupIds: selectedGroups,
          collectionChannel: 'web',
          startsAt: null,
          endsAt,
        });
        if (!created?.id) throw new Error('A pesquisa não foi criada. Tente novamente.');
        surveyId = created.id;
        draftWasSaved = true;
        setCreatedSurveyId(surveyId);
      }

      await post(`/surveys/${surveyId}/open`, {});

      setTitle('');
      setCreatedSurveyId(null);
      onSuccess(surveyId);
      onClose();
    } catch (err: any) {
      setError(draftWasSaved
        ? `O rascunho foi salvo, mas a coleta não abriu: ${err?.message || 'erro inesperado'}. Corrija o problema e tente abrir de novo, ou feche a janela para encontrar o rascunho em Pesquisas.`
        : err?.message || 'Erro ao criar o ciclo de pesquisa.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabels: Record<1 | 2 | 3, string> = {
    1: 'Etapa 1 de 3 · Identificação da Coleta',
    2: 'Etapa 2 de 3 · Instrumento & Público',
    3: 'Etapa 3 de 3 · Prazo & Lançamento',
  };

  const selectedGroupObjects = groups.filter((g) => selectedGroups.includes(g.id));
  const uniqueMemberCount = new Set(selectedGroupObjects.flatMap((g) => g.memberIds || [])).size;
  const selectedModel = CATALOG_MODELS.find((item) => item.id === modelId) || CATALOG_MODELS[0];

  return (
    <div className="dialog-overlay" role="dialog" aria-modal="true">
      <div className="dialog-box max-w-lg max-h-[90vh] overflow-y-auto" data-tour="survey-modal-box">
        <div className="dialog-header flex items-center justify-between pb-3 border-b border-border">
          <div>
            <h2 className="dialog-title text-base font-bold m-0 text-primary">
              Iniciar Novo Ciclo de Coleta
            </h2>
            <span className="text-[11px] color-text-muted">{stepLabels[step]}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        {/* Barra de progresso */}
        <div className="app-progress-track is-compact" role="progressbar" aria-label="Etapa da pesquisa" aria-valuemin={0} aria-valuemax={100} aria-valuenow={(step / 3) * 100}>
          <div
            className="app-progress-fill"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>

        <form onSubmit={handleSubmit} className="dialog-body space-y-4 pt-4">
          {error && (
            <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation flex-shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* ETAPA 1: Nome & Ciclo */}
          {step === 1 && (
            <div className="space-y-4" data-tour="survey-step-1">
              <div>
                <label className="label text-xs font-semibold block mb-1.5">Título da Pesquisa *</label>
                <input
                  type="text"
                  className="input w-full text-sm"
                  placeholder="Ex: Diagnóstico Psicossocial NR-1"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                  required
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {['Diagnóstico Psicossocial NR-1', 'Escuta de Clima & Demandas', 'Avaliação Anual HSE'].map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      className="btn btn-secondary btn-xs text-[10px]"
                      onClick={() => setTitle(sug)}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label text-xs font-semibold block mb-1.5">Ciclo de Referência *</label>
                <input
                  type="text"
                  className="input w-full text-sm"
                  placeholder="Ex: Ciclo Novembro/2026"
                  value={cycle}
                  onChange={(e) => setCycle(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          {/* ETAPA 2: Instrumento & Setores */}
          {step === 2 && (
            <div className="space-y-4" data-tour="survey-step-2">
              <div>
                <label className="label text-xs font-semibold block mb-1.5">Instrumento Aplicado</label>
                <select className="input w-full text-sm mb-3" value={modelId} onChange={(event) => setModelId(event.target.value)}>
                  {CATALOG_MODELS.map((model) => <option key={model.id} value={model.id} disabled={model.available === false}>{model.name}{model.available === false ? ' · indisponível' : ''}</option>)}
                </select>
                <div className="card p-3.5 border border-primary bg-primary-subtle/20">
                  <div className="flex items-center justify-between mb-1">
                    <span className="badge badge-neutral text-[10px]">{selectedModel.category}</span>
                    <span className="badge badge-primary text-[10px]">{selectedModel.methodologicalStatus}</span>
                  </div>
                  <h4 className="font-semibold text-xs mb-1 text-primary">{selectedModel.name}</h4>
                  <p className="text-[11px] color-text-secondary m-0 leading-snug">
                    {selectedModel.description}
                  </p>
                  <p className="text-[11px] color-text-secondary mt-2 mb-0 leading-snug">{selectedModel.warning}</p>
                  <a href="/metodologia" target="_blank" rel="noreferrer" className="inline-block mt-2 text-[11px] text-primary underline">
                    Ver fonte, licença e limites
                  </a>
                </div>
              </div>

              <div>
                <label className="label text-xs font-semibold block mb-1">Setores / GHEs Participantes *</label>
                <p className="text-[11px] color-text-muted mb-2.5">
                  Médias por setor só aparecem quando houver pelo menos 5 respostas naquele setor.
                </p>
                {groups.length === 0 ? (
                  <div className="p-3 rounded-lg bg-warning-bg border border-warning-border text-xs text-warning-text">
                    Nenhum setor encontrado. Cadastre colaboradores e setores na aba <strong>Equipe &amp; GHEs</strong>.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      {groups.map((group) => {
                        const isSelected = selectedGroups.includes(group.id);
                        const count = group.memberIds?.length || 0;
                        return (
                          <button
                            type="button"
                            key={group.id}
                            className={`btn btn-xs ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => toggleGroup(group.id)}
                          >
                            <i
                              className={`fa-solid ${isSelected ? 'fa-check' : 'fa-plus'} mr-1 text-[10px]`}
                              aria-hidden="true"
                            />
                            {group.name} ({count})
                          </button>
                        );
                      })}
                    </div>
                    {selectedGroups.length > 0 && uniqueMemberCount > 0 && uniqueMemberCount < 5 && (
                      <div className="mt-2.5 p-2.5 rounded-lg bg-warning-bg border border-warning-border text-[11px] text-warning-text">
                        <i className="fa-solid fa-circle-info mr-1.5" aria-hidden="true" />
                        Você selecionou <strong>{uniqueMemberCount}</strong> {uniqueMemberCount === 1 ? 'colaborador único' : 'colaboradores únicos'}. O rascunho será salvo, mas para abrir a coleta serão necessários ao menos <strong>5</strong>.
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* ETAPA 3: Prazo & Lançamento */}
          {step === 3 && (
            <div className="space-y-4" data-tour="survey-step-3">
              <div>
                <label className="label text-xs font-semibold block mb-2">Duração da Coleta</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {DURATION_OPTIONS.map((opt) => {
                    const active = durationDays === opt.days;
                    return (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() => setDurationDays(opt.days)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'border-primary bg-primary-subtle text-primary shadow-xs'
                            : 'border-border bg-surface hover:border-border-strong'
                        }`}
                      >
                        <div className="font-bold text-xs">{opt.label}</div>
                        <div className="text-[10px] color-text-secondary mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-subtle border border-border space-y-2 text-xs">
                <div className="font-semibold color-text-primary flex items-center gap-1.5">
                  <i className="fa-solid fa-circle-check text-primary" aria-hidden="true" />
                  Resumo do lançamento
                </div>
                <div className="color-text-secondary space-y-1 text-[11px]">
                  <div><strong>Título:</strong> {title}</div>
                  <div><strong>Ciclo:</strong> {cycle}</div>
                  <div><strong>Público:</strong> {selectedGroupObjects.map((g) => g.name).join(', ')}</div>
                  <div><strong>Distribuição:</strong> E-mail, planilha ou QR Code (único ou individual)</div>
                </div>
              </div>
            </div>
          )}

          <div className="dialog-footer pt-3 border-t border-border flex justify-between gap-2">
            {step > 1 ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setError(null); setStep((s) => (s === 3 ? 2 : 1)); }}
                disabled={submitting}
              >
                <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
              </button>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={submitting}>
                Cancelar
              </button>
            )}

            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting || (step === 2 && groups.length === 0)}>
              {step < 3 ? (
                <>Continuar <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" /></>
              ) : submitting ? (
                <><i className="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true" /> Criando...</>
              ) : (
                <><i className="fa-solid fa-paper-plane mr-1" aria-hidden="true" /> Confirmar e abrir coleta</>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
