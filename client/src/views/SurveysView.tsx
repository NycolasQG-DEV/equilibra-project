import React, { useEffect, useRef, useState } from 'react';
import { GuidedEmptyState } from '../components/GuidedEmptyState';
import type { Survey } from '../../../types';

interface SurveysViewProps {
  surveys: Survey[];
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

export const SurveysView: React.FC<SurveysViewProps> = ({
  surveys,
  onCreateNew,
  onOpenSurvey,
  onDeleteSurvey,
  onViewResults,
}) => {
  const [filter, setFilter] = useState<'all' | 'open' | 'closed' | 'draft'>('all');
  const [search, setSearch] = useState('');
  const [surveyToDelete, setSurveyToDelete] = useState<Survey | null>(null);
  const [deleteSecondsLeft, setDeleteSecondsLeft] = useState(4);
  const [deleteProgress, setDeleteProgress] = useState(0);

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
  }, [surveyToDelete]);

  const filteredSurveys = surveys.filter((s) => {
    const matchesFilter = filter === 'all' || s.status === filter;
    const matchesSearch =
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.cycle.toLowerCase().includes(search.toLowerCase()) ||
      s.model.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="p-6 max-w-7xl mx-auto" ref={containerRef}>
      {/* Cabeçalho da View */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Pesquisas & Ciclos de Diagnóstico</h1>
          <p className="page-subtitle">
            Gerencie os ciclos psicossociais, acompanhe a taxa de adesão e abra novas coletas.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onCreateNew}>
          <i className="fa-solid fa-plus mr-1" aria-hidden="true" />
          <span>Nova Pesquisa</span>
        </button>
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
            steps={[
              { label: 'Confirme que o setor tem pelo menos 5 colaboradores cadastrados.' },
              { label: 'Crie a coleta em 3 passos simples e dispare os links seguros.' },
              { label: 'Acompanhe a adesão em tempo real e gere o diagnóstico ao encerrar.' },
            ]}
            primaryAction={{
              label: 'Iniciar Primeira Coleta',
              icon: 'fa-plus',
              onClick: onCreateNew,
            }}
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
                    {survey.status === 'draft' && 'Agendada / Rascunho'}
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
                    <span>/ {survey.totalMembersCount || 0} respostas</span>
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
                  <button type="button" className="btn btn-primary btn-sm flex-1" onClick={() => onOpenSurvey(survey.id)}>
                    <i className="fa-solid fa-play" aria-hidden="true" /> Iniciar Coleta
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-ghost btn-sm color-danger"
                  onClick={() => setSurveyToDelete(survey)}
                  title="Excluir Pesquisa"
                >
                  <i className="fa-solid fa-trash-can" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Exclusão com Progress Bar */}
      {surveyToDelete && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header">
              <h2 className="dialog-title color-danger">
                <i className="fa-solid fa-triangle-exclamation mr-2" aria-hidden="true" />
                Excluir Pesquisa Permanentemente
              </h2>
            </div>
            <div className="dialog-body">
              <p className="mb-4">
                Você está prestes a excluir <strong>{surveyToDelete.title}</strong>. Esta ação não poderá ser desfeita.
              </p>

              <div className="card bg-surface-subtle p-3 mb-4 rounded-md">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span>Aguarde para confirmar:</span>
                  <strong className="badge badge-neutral">{deleteSecondsLeft}s</strong>
                </div>
                <div className="delete-survey-progress">
                  <div
                    className="delete-survey-progress-bar"
                    style={{ width: `${deleteProgress}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="dialog-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSurveyToDelete(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleteSecondsLeft > 0}
                onClick={() => {
                  onDeleteSurvey(surveyToDelete.id);
                  setSurveyToDelete(null);
                }}
              >
                <i className="fa-solid fa-trash-can" aria-hidden="true" /> Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
