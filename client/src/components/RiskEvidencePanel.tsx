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
}

const TYPE_LABELS: Record<EvidenceType, string> = {
  observacao: 'Observação',
  documento: 'Documento',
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
          <h3 id={`risk-evidence-title-${assessmentId}`}>Fontes para esta análise</h3>
          <p>{sourceTitle}{cycle ? ` · ${cycle}` : ''}</p>
        </div>
        {!isViewer && !formOpen && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { resetForm(); setFormOpen(true); }}>
            <i className="fa-solid fa-plus mr-1" aria-hidden="true" /> Adicionar contexto
          </button>
        )}
      </div>

      <p className="risk-evidence-hint">O resultado do ciclo já está vinculado. Registre outra fonte só se ela ajudar a entender este fator.</p>

      {error && !formOpen ? (
        <p className="form-error" role="alert">
          {error}{' '}
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setError(''); setLoading(true); void load(); }}>Tentar novamente</button>
        </p>
      ) : loading ? (
        <div className="skeleton skeleton-row" aria-label="Carregando fontes" />
      ) : linked.length === 0 ? (
        <p className="risk-evidence-empty">Nenhuma fonte complementar vinculada. Não é preciso anexar arquivo nem criar registro para continuar.</p>
      ) : (
        <ul className="risk-evidence-list">
          {linked.map((record) => (
            <li key={record.id}>
              <div className="risk-evidence-record-heading">
                <strong>{record.title}</strong>
                <span>{TYPE_LABELS[record.type] || 'Fonte'} · {displayDate(record.collectionDate)}</span>
              </div>
              {(record.activityDescription || record.observationNotes) && (
                <p>{record.activityDescription || record.observationNotes}</p>
              )}
              {record.sourceDocument && <small>Referência: {record.sourceDocument}</small>}
              {(record.assessmentId !== assessmentId && record.surveyId === surveyId) && <small>Fonte compartilhada do ciclo</small>}
            </li>
          ))}
        </ul>
      )}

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
                {type === 'documento' ? 'Nome ou referência do documento' : 'Qual fonte ajuda a entender o risco?'}
              </label>
              <input id={`risk-evidence-title-input-${assessmentId}`} className="form-input" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={type === 'documento' ? 'Ex.: registro mensal de horas extras' : 'Ex.: observação no fechamento mensal'} />
            </div>
            {type !== 'documento' ? (
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor={`risk-evidence-context-${assessmentId}`}>Contexto <span className="form-hint">(opcional)</span></label>
                <textarea id={`risk-evidence-context-${assessmentId}`} className="form-textarea" rows={2} maxLength={1000} value={context} onChange={(event) => setContext(event.target.value)} placeholder="Registre apenas o que muda a compreensão deste fator. Não inclua nomes ou respostas individuais." />
              </div>
            ) : (
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor={`risk-evidence-reference-${assessmentId}`}>Onde localizar <span className="form-hint">(opcional)</span></label>
                <input id={`risk-evidence-reference-${assessmentId}`} className="form-input" maxLength={500} value={sourceDocument} onChange={(event) => setSourceDocument(event.target.value)} placeholder="Ex.: RH · relatório mensal · pasta compartilhada" />
                <small className="form-hint">Este campo registra a referência. Não envia nem armazena o arquivo.</small>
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
