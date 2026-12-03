import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { get, post } from '../core/api';

type EvidenceType = 'observacao' | 'documento' | 'indicador_agregado' | 'questionario' | 'grupo_focal' | 'entrevista';

interface EvidenceRecord {
  id: string;
  assessmentId?: string | null;
  surveyId?: string | null;
  type: EvidenceType;
  title: string;
  collectionDate: string;
  activityDescription?: string | null;
  observationNotes?: string | null;
  sourceDocument?: string | null;
}

interface RiskEvidencePanelProps {
  assessmentId: string;
  surveyId?: string;
  sourceTitle: string;
  cycle?: string;
  role?: string;
  onSaved?: () => void;
  usedEvidenceIds?: string[];
}

const TYPE_LABELS: Record<EvidenceType, string> = {
  observacao: 'Observação do trabalho',
  documento: 'Registro ou documento',
  indicador_agregado: 'Indicador agregado',
  questionario: 'Questionário',
  grupo_focal: 'Grupo focal',
  entrevista: 'Entrevista',
};

const TYPE_OPTIONS = Object.entries(TYPE_LABELS) as Array<[EvidenceType, string]>;

function today() {
  return new Date().toLocaleDateString('sv-SE');
}

function displayDate(value: string) {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

export const RiskEvidencePanel: React.FC<RiskEvidencePanelProps> = ({
  assessmentId,
  surveyId,
  sourceTitle,
  cycle,
  role,
  onSaved,
  usedEvidenceIds = [],
}) => {
  const isViewer = role === 'viewer';
  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [type, setType] = useState<EvidenceType>('observacao');
  const [title, setTitle] = useState('');
  const [collectionDate, setCollectionDate] = useState(today);
  const [context, setContext] = useState('');
  const [sourceDocument, setSourceDocument] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await get<EvidenceRecord[]>('/evidence');
      setRecords(Array.isArray(data) ? data : []);
    } catch {
      setError('Não foi possível carregar as fontes deste ciclo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const linked = useMemo(() => records
    .filter((record) => record.assessmentId === assessmentId || Boolean(surveyId && record.surveyId === surveyId))
    .sort((a, b) => b.collectionDate.localeCompare(a.collectionDate)), [records, assessmentId, surveyId]);

  const resetForm = () => {
    setType('observacao');
    setTitle('');
    setCollectionDate(today());
    setContext('');
    setSourceDocument('');
    setError('');
  };

  const save = async () => {
    if (title.trim().length < 3) {
      setError(type === 'documento' ? 'Informe o nome ou a referência do documento.' : 'Descreva a fonte em poucas palavras.');
      return;
    }
    if (!collectionDate) {
      setError('Informe a data da fonte.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await post('/evidence', {
        type,
        title: title.trim(),
        collectionDate,
        activityDescription: context.trim() || undefined,
        sourceDocument: sourceDocument.trim() || undefined,
        assessmentId,
        surveyId: surveyId || undefined,
      });
      setFormOpen(false);
      resetForm();
      await load();
      onSaved?.();
    } catch (cause: any) {
      setError(cause?.message || 'Não foi possível salvar a fonte. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="risk-evidence-panel detail-row detail-row--full" aria-labelledby={`risk-evidence-title-${assessmentId}`}>
      <div className="risk-evidence-heading">
        <div>
          <h3 id={`risk-evidence-title-${assessmentId}`}>Contexto complementar <span>Opcional</span></h3>
          <p>Pesquisa vinculada: {sourceTitle}{cycle ? ` · ${cycle}` : ''}</p>
        </div>
        {!isViewer && !formOpen && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { resetForm(); setFormOpen(true); }}>
            <i className="fa-solid fa-plus mr-1" aria-hidden="true" /> Adicionar registro
          </button>
        )}
      </div>

      <p className="risk-evidence-hint">A pesquisa já está vinculada. Registre observação do trabalho ou dado coletivo apenas se mudar a leitura; a recomendação será atualizada uma vez e salva.</p>

      {error && !formOpen ? (
        <p className="form-error" role="alert">
          {error}{' '}
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setError(''); setLoading(true); void load(); }}>Tentar novamente</button>
        </p>
      ) : loading ? (
        <div className="skeleton skeleton-row" aria-label="Carregando fontes" />
      ) : linked.length > 0 ? (
        <ul className="risk-evidence-list">
          {linked.map((record) => (
            <li key={record.id}>
              <div className="risk-evidence-record-heading">
                <strong>{record.title}</strong>
                <span>{TYPE_LABELS[record.type] || 'Fonte'} · {displayDate(record.collectionDate)}</span>
                {usedEvidenceIds.includes(record.id) && <small className="risk-evidence-used">Considerado nesta recomendação</small>}
              </div>
              {(record.activityDescription || record.observationNotes) && (
                <p>{record.activityDescription || record.observationNotes}</p>
              )}
              {record.sourceDocument && <small>Referência: {record.sourceDocument}</small>}
              {(record.assessmentId !== assessmentId && record.surveyId === surveyId) && <small>Fonte compartilhada do ciclo</small>}
            </li>
          ))}
        </ul>
      ) : null}

      {formOpen && (
        <div className="risk-evidence-form">
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor={`risk-evidence-type-${assessmentId}`}>Tipo de fonte</label>
              <select id={`risk-evidence-type-${assessmentId}`} className="form-select" value={type} onChange={(event) => setType(event.target.value as EvidenceType)}>
                {TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor={`risk-evidence-date-${assessmentId}`}>Data</label>
              <input id={`risk-evidence-date-${assessmentId}`} className="form-input" type="date" value={collectionDate} onChange={(event) => setCollectionDate(event.target.value)} />
            </div>
            <div className="form-group form-group--full">
              <label className="form-label" htmlFor={`risk-evidence-title-input-${assessmentId}`}>
                {type === 'documento' ? 'Que registro ajuda a entender o trabalho?' : 'O que foi observado ou conversado?'}
              </label>
              <input id={`risk-evidence-title-input-${assessmentId}`} className="form-input" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={type === 'documento' ? 'Ex.: apontamento de horas extras do setor' : 'Ex.: acúmulo de tarefas no fechamento mensal'} />
            </div>
            {type !== 'documento' ? (
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor={`risk-evidence-context-${assessmentId}`}>Como isso aparece na atividade? <span className="form-hint">(opcional)</span></label>
                <textarea id={`risk-evidence-context-${assessmentId}`} className="form-textarea" rows={2} maxLength={1000} value={context} onChange={(event) => setContext(event.target.value)} placeholder="Descreva a tarefa, frequência ou condição observada. Sem nomes ou relatos individuais." />
              </div>
            ) : (
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor={`risk-evidence-reference-${assessmentId}`}>Onde localizar <span className="form-hint">(opcional)</span></label>
                <input id={`risk-evidence-reference-${assessmentId}`} className="form-input" maxLength={500} value={sourceDocument} onChange={(event) => setSourceDocument(event.target.value)} placeholder="Ex.: RH · relatório mensal · pasta compartilhada" />
                <small className="form-hint">Informe onde a equipe pode localizar o registro. A plataforma não recebe o arquivo.</small>
              </div>
            )}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="risk-evidence-form-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFormOpen(false); resetForm(); }} disabled={saving}>Cancelar</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar fonte'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
