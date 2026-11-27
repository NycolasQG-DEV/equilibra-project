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

        {/* Porte: chips horizontais, não cards verticais */}
        <div>
          <label className="label text-xs font-semibold block mb-2">Porte aproximado</label>
          <div style={{ display: 'flex', gap: 8 }}>
            {COMPANY_SIZES.map((item) => {
              const selected = size === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSize(item.id)}
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1.5px solid ${selected ? 'var(--color-primary)' : 'var(--color-border)'}`,
                    background: selected ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'all 0.15s',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: selected ? 'var(--color-primary)' : 'var(--color-text-primary)' }}>
                    {item.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 2 }}>
                    {item.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="label text-xs font-semibold block mb-1.5">
            CNPJ <span style={{ fontWeight: 400, color: 'var(--color-text-muted)' }}>(opcional)</span>
          </label>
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
          <div className="flex flex-wrap gap-1.5">
            {SECTORS.map((s) => (
              <button
                type="button"
                key={s}
                style={{
                  padding: '5px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: sector === s ? 600 : 400,
                  border: `1.5px solid ${sector === s ? 'var(--color-primary)' : 'var(--color-border)'}`,
                  background: sector === s ? 'var(--color-primary-subtle)' : 'transparent',
                  color: sector === s ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  transition: 'all 0.12s',
                }}
                onClick={() => setSector(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label text-xs font-semibold block mb-1.5">Setores / GHEs iniciais</label>
          <p style={{ fontSize: 11, color: 'var(--color-text-muted)', margin: '0 0 10px' }}>
            Clique para adicionar ou digite abaixo. Setores com ≥ 5 respostas geram relatório próprio.
          </p>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {QUICK_DEPARTMENTS.map((dept) => {
              const active = departments.includes(dept);
              return (
                <button
                  key={dept}
                  type="button"
                  style={{
                    padding: '5px 12px',
                    borderRadius: 20,
                    fontSize: 12,
                    fontWeight: active ? 600 : 400,
                    border: `1.5px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
                    background: active ? 'var(--color-primary-subtle)' : 'transparent',
                    color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                    cursor: 'pointer',
                    transition: 'all 0.12s',
                  }}
                  onClick={() => toggleDepartment(dept)}
                >
                  {active && <i className="fa-solid fa-check mr-1 text-[10px]" aria-hidden="true" />}
                  {dept}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1 text-xs"
              placeholder="Outro (ex: Logística, GHE-01)..."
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
                <span key={dept} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '3px 10px 3px 10px',
                  borderRadius: 20,
                  fontSize: 11,
                  fontWeight: 600,
                  background: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                  border: '1px solid var(--color-primary-border)',
                }}>
                  {dept}
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', opacity: 0.6, color: 'inherit' }}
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* Confirmação compacta no topo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44, height: 44, flexShrink: 0,
            borderRadius: '50%',
            background: 'var(--color-success-bg)',
            border: '1px solid var(--color-success-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <i className="fa-solid fa-check" style={{ fontSize: 16, color: 'var(--color-success)' }} aria-hidden="true" />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {companyName || 'Sua Empresa'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>
              {[COMPANY_SIZES.find((s) => s.id === size)?.label, sector].filter(Boolean).join(' · ') || 'Configuração básica pronta'}
            </div>
          </div>
        </div>

        {/* Linha */}
        <div style={{ height: 1, background: 'var(--color-border)' }} />

        {/* Dois blocos lado a lado */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {/* Empresa */}
          <div style={{
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              <i className="fa-solid fa-building mr-1.5" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
              Empresa
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: 2 }}>
              {companyName || '—'}
            </div>
            {size && (
              <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
                {COMPANY_SIZES.find((s) => s.id === size)?.label} · {COMPANY_SIZES.find((s) => s.id === size)?.sub}
              </div>
            )}
          </div>

          {/* Setores */}
          <div style={{
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              <i className="fa-solid fa-layer-group mr-1.5" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
              Setores ({departments.length || 1})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {departments.length > 0
                ? departments.map((d) => (
                    <span key={d} style={{
                      fontSize: 11, padding: '2px 8px',
                      background: 'var(--color-primary-subtle)',
                      color: 'var(--color-primary)',
                      borderRadius: 20,
                      fontWeight: 600,
                    }}>{d}</span>
                  ))
                : <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Geral (padrão)</span>
              }
            </div>
          </div>
        </div>

        {/* Nota mínima */}
        <p style={{ fontSize: 11, color: 'var(--color-text-muted)', margin: 0 }}>
          Dados completos (CNPJ, CNAE, responsável técnico) podem ser adicionados depois em <strong style={{ color: 'var(--color-text-secondary)' }}>Empresas</strong>.
        </p>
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
