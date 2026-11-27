import React, { useState } from 'react';
import { post, put } from '../core/api';

interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  icon: string;
}

const STEPS: OnboardingStep[] = [
  {
    id: 'company',
    title: 'Sua Empresa',
    description: 'Nome e porte da organização para calibrar o ambiente',
    icon: 'fa-building',
  },
  {
    id: 'structure',
    title: 'Setores & Equipes',
    description: 'Escolha ou adicione os grupos que participarão das escutas',
    icon: 'fa-layer-group',
  },
  {
    id: 'review',
    title: 'Tudo Pronto',
    description: 'Confira os dados básicos antes de abrir a plataforma',
    icon: 'fa-circle-check',
  },
];

const SECTORS = [
  'Escritório & Serviços',
  'Indústria & Produção',
  'Logística & Transporte',
  'Varejo & Atendimento',
  'Saúde & Cuidado',
  'Tecnologia',
  'Educação',
  'Outro',
];

const QUICK_DEPARTMENTS = ['Administrativo', 'Operacional', 'Comercial', 'Tecnologia', 'RH & Gestão'];

const COMPANY_SIZES = [
  { id: 'pequena' as const, label: 'Pequena', sub: 'Até 99 pessoas' },
  { id: 'media' as const, label: 'Média', sub: '100 a 499 pessoas' },
  { id: 'grande' as const, label: 'Grande', sub: '500+ pessoas' },
];

interface OnboardingViewProps {
  onComplete: () => void;
  onSkip?: () => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({ onComplete, onSkip }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [size, setSize] = useState<'pequena' | 'media' | 'grande' | ''>('');
  const [sector, setSector] = useState('');
  const [departments, setDepartments] = useState<string[]>([]);
  const [newDepartment, setNewDepartment] = useState('');

  const addDepartment = (raw?: string) => {
    const name = (raw ?? newDepartment).trim();
    if (!name || departments.includes(name)) return;
    setDepartments((prev) => [...prev, name]);
    if (!raw) setNewDepartment('');
  };

  const toggleDepartment = (name: string) => {
    setDepartments((prev) =>
      prev.includes(name) ? prev.filter((d) => d !== name) : [...prev, name]
    );
  };

  const handleNext = () => {
    setError(null);
    if (currentStep === 0 && !companyName.trim()) {
      setError('Informe o nome da empresa para continuar.');
      return;
    }
    setCurrentStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const handleBack = () => {
    setError(null);
    setCurrentStep((s) => Math.max(s - 1, 0));
  };

  const handleFinish = async () => {
    try {
      setSaving(true);
      setError(null);

      const deptNames = departments.length > 0 ? departments : ['Geral'];
      for (const dept of deptNames) {
        try {
          await post('/groups', { name: dept });
        } catch {
          // Ignora se já existir
        }
      }

      await put('/meta/account', {
        companyName: companyName.trim() || undefined,
        onboardingContext: {
          cnpj: cnpj.trim() || undefined,
          sector,
          size,
          completedAt: new Date().toISOString(),
        },
      });

      onComplete();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar configuração. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const stepContent: Record<string, React.ReactNode> = {
    company: (
      <div className="space-y-5">
        <div>
          <label className="label text-xs font-semibold block mb-1.5">Nome da Empresa / Organização *</label>
          <input
            type="text"
            className="input w-full"
            placeholder="Ex: Metalúrgica Horizonte Ltda"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            autoFocus
          />
        </div>

        <div>
          <label className="label text-xs font-semibold block mb-2">Porte aproximado</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {COMPANY_SIZES.map((item) => {
              const selected = size === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSize(item.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-primary bg-primary-subtle text-primary shadow-xs'
                      : 'border-border bg-surface hover:border-border-strong'
                  }`}
                >
                  <div className="font-semibold text-xs">{item.label}</div>
                  <div className="text-[11px] color-text-secondary mt-0.5">{item.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="label text-xs font-semibold block mb-1.5">CNPJ (opcional)</label>
          <input
            type="text"
            className="input w-full"
            placeholder="00.000.000/0001-00"
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
          />
        </div>
      </div>
    ),

    structure: (
      <div className="space-y-5">
        <div>
          <label className="label text-xs font-semibold block mb-2">Ramo de Atuação</label>
          <div className="flex flex-wrap gap-2">
            {SECTORS.map((s) => (
              <button
                type="button"
                key={s}
                className={`btn btn-xs ${sector === s ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSector(s)}
              >
                {sector === s && <i className="fa-solid fa-check mr-1 text-[10px]" aria-hidden="true" />}
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label text-xs font-semibold block mb-1">Setores / GHEs iniciais</label>
          <p className="text-[11px] color-text-muted mb-2.5">
            Selecione sugestões com 1 clique ou digite os setores da empresa. Setores com ≥ 5 respostas exibem recorte próprio.
          </p>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {QUICK_DEPARTMENTS.map((dept) => {
              const active = departments.includes(dept);
              return (
                <button
                  key={dept}
                  type="button"
                  className={`btn btn-xs ${active ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => toggleDepartment(dept)}
                >
                  <i className={`fa-solid ${active ? 'fa-check' : 'fa-plus'} mr-1 text-[10px]`} aria-hidden="true" />
                  {dept}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1 text-xs"
              placeholder="Outro setor (ex: Logística, Soldagem)..."
              value={newDepartment}
              onChange={(e) => setNewDepartment(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addDepartment())}
            />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addDepartment()}>
              <i className="fa-solid fa-plus" aria-hidden="true" /> Adicionar
            </button>
          </div>

          {departments.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {departments.map((dept) => (
                <span key={dept} className="badge badge-primary text-xs flex items-center gap-1.5 pl-2.5 pr-1.5 py-1">
                  {dept}
                  <button
                    type="button"
                    className="bg-transparent border-0 p-0 cursor-pointer opacity-75 hover:opacity-100 text-inherit"
                    onClick={() => toggleDepartment(dept)}
                    aria-label={`Remover ${dept}`}
                  >
                    <i className="fa-solid fa-xmark text-[10px]" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    ),

    review: (
      <div className="space-y-4">
        <div className="p-3.5 bg-primary-subtle border border-primary-border rounded-xl text-xs flex items-start gap-2.5">
          <i className="fa-solid fa-circle-check text-primary mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold text-primary">Ambiente pronto para configurar!</div>
            <p className="color-text-secondary m-0 mt-0.5">
              Você poderá editar CNPJ, CNAE, responsáveis técnicos e adicionar mais setores a qualquer momento em <strong>Empresas &amp; GHEs</strong>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="card p-4 bg-surface border border-border space-y-1.5">
            <h4 className="text-xs font-bold text-primary flex items-center gap-1.5 m-0">
              <i className="fa-solid fa-building" aria-hidden="true" /> Empresa
            </h4>
            <div className="text-xs space-y-1 color-text-secondary pt-1">
              <p className="m-0"><strong>Nome:</strong> {companyName || '—'}</p>
              <p className="m-0"><strong>Porte:</strong> {COMPANY_SIZES.find((s) => s.id === size)?.label || 'Não informado'}</p>
              <p className="m-0"><strong>Ramo:</strong> {sector || 'Não informado'}</p>
            </div>
          </div>

          <div className="card p-4 bg-surface border border-border space-y-1.5">
            <h4 className="text-xs font-bold text-primary flex items-center gap-1.5 m-0">
              <i className="fa-solid fa-layer-group" aria-hidden="true" /> Setores ({departments.length || 1})
            </h4>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {departments.length > 0 ? (
                departments.map((d) => (
                  <span key={d} className="badge badge-primary text-[10px]">{d}</span>
                ))
              ) : (
                <span className="badge badge-neutral text-[10px]">Geral (padrão)</span>
              )}
            </div>
          </div>
        </div>
      </div>
    ),
  };

  return (
    <div className="min-h-screen bg-surface-subtle flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-xl space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-primary text-white text-xl mb-3 shadow-sm">
            <i className="fa-solid fa-scale-balanced" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold color-text-primary tracking-tight m-0">Configuração Rápida</h1>
          <p className="text-xs color-text-secondary mt-1">
            Apenas o essencial para iniciar seu primeiro diagnóstico
          </p>
        </div>

        {/* Barra de Etapas */}
        <div className="flex items-center gap-2">
          {STEPS.map((step, idx) => (
            <React.Fragment key={step.id}>
              <div className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border transition-all ${
                    idx < currentStep
                      ? 'bg-success border-success text-white'
                      : idx === currentStep
                        ? 'bg-primary border-primary text-white'
                        : 'bg-surface border-border color-text-muted'
                  }`}
                >
                  {idx < currentStep ? <i className="fa-solid fa-check text-[10px]" aria-hidden="true" /> : idx + 1}
                </div>
                <span className={`text-xs hidden sm:inline ${idx === currentStep ? 'font-semibold text-primary' : 'color-text-muted'}`}>
                  {step.title}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 transition-colors ${idx < currentStep ? 'bg-success' : 'bg-border'}`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* Card da Etapa */}
        <div className="card p-6 bg-surface border border-border shadow-sm space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-border">
            <div className="w-9 h-9 rounded-xl bg-primary-subtle flex items-center justify-center text-primary">
              <i className={`fa-solid ${STEPS[currentStep].icon}`} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold color-text-primary m-0">{STEPS[currentStep].title}</h2>
              <p className="text-xs color-text-muted m-0">{STEPS[currentStep].description}</p>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-danger-subtle border border-danger rounded-lg text-xs flex items-center gap-2 text-danger">
              <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {stepContent[STEPS[currentStep].id]}
        </div>

        {/* Navegação */}
        <div className="flex items-center justify-between gap-4">
          <div>
            {onSkip && currentStep === 0 && (
              <button type="button" className="btn btn-ghost btn-sm text-xs color-text-muted" onClick={onSkip}>
                Configurar depois
              </button>
            )}
            {currentStep > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleBack}>
                <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
              </button>
            )}
          </div>

          <div>
            {currentStep < STEPS.length - 1 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleNext}>
                Avançar <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm font-semibold"
                onClick={handleFinish}
                disabled={saving}
              >
                {saving ? (
                  <><i className="fa-solid fa-spinner fa-spin mr-1.5" aria-hidden="true" /> Salvando...</>
                ) : (
                  <><i className="fa-solid fa-circle-check mr-1.5" aria-hidden="true" /> Confirmar &amp; Entrar</>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
