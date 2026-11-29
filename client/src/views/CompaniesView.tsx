import React, { useEffect, useState } from 'react';
import { get, post, put } from '../core/api';
import { GuidedEmptyState } from '../components/GuidedEmptyState';

interface Company {
  id: string;
  name: string;
  cnpj?: string;
  cnae?: string;
  riskGrade?: number;
  isPrimary?: boolean;
  technicalResponsible?: {
    name?: string;
    registry?: string;
    uf?: string;
  } | null;
  createdAt?: string;
  workContext?: {
    sector?: string; mainActivity?: string; employeeRange?: string; workModel?: string;
    shifts?: string[]; seasonality?: string; recentChanges?: string; preventionPractices?: string[];
  };
}

interface CompaniesViewProps {
  activeOrgId: string;
  user?: { name: string; email: string } | null;
  canReturnToPanel?: boolean;
  onSelectCompany: (orgId: string) => void;
  onReturnToPanel?: () => void;
  onOrganizationsChanged: () => Promise<void> | void;
  onLogout?: () => void;
}

export const CompaniesView: React.FC<CompaniesViewProps> = ({
  activeOrgId,
  user,
  canReturnToPanel,
  onSelectCompany,
  onReturnToPanel,
  onOrganizationsChanged,
  onLogout,
}) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal Criar / Editar (2 etapas leves)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [compName, setCompName] = useState('');
  const [compCnpj, setCompCnpj] = useState('');
  const [compCnae, setCompCnae] = useState('');
  const [compRiskGrade, setCompRiskGrade] = useState(2);
  const [rtName, setRtName] = useState('');
  const [rtRegistry, setRtRegistry] = useState('');
  const [rtUf, setRtUf] = useState('');
  const [workContext, setWorkContext] = useState<NonNullable<Company['workContext']>>({ sector: '', mainActivity: '', employeeRange: '', workModel: '', shifts: [], seasonality: '', recentChanges: '', preventionPractices: [] });
  const [submitting, setSubmitting] = useState(false);

  const loadCompanies = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await get<Company[]>('/organizations');
      if (Array.isArray(data)) setCompanies(data);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar empresas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  const showToast = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 4000);
  };

  const openCreateModal = () => {
    setError(null);
    setEditingCompany(null);
    setStep(1);
    setCompName('');
    setCompCnpj('');
    setCompCnae('');
    setCompRiskGrade(2);
    setRtName('');
    setRtRegistry('');
    setRtUf('');
    setWorkContext({ sector: '', mainActivity: '', employeeRange: '', workModel: '', shifts: [], seasonality: '', recentChanges: '', preventionPractices: [] });
    setModalOpen(true);
  };

  const openEditModal = (company: Company) => {
    setError(null);
    setEditingCompany(company);
    setStep(1);
    setCompName(company.name || '');
    setCompCnpj(company.cnpj || '');
    setCompCnae(company.cnae || '');
    setCompRiskGrade(company.riskGrade || 2);
    setRtName(company.technicalResponsible?.name || '');
    setRtRegistry(company.technicalResponsible?.registry || '');
    setRtUf(company.technicalResponsible?.uf || '');
    setWorkContext({ sector: company.workContext?.sector || '', mainActivity: company.workContext?.mainActivity || '', employeeRange: company.workContext?.employeeRange || '', workModel: company.workContext?.workModel || '', shifts: company.workContext?.shifts || [], seasonality: company.workContext?.seasonality || '', recentChanges: company.workContext?.recentChanges || '', preventionPractices: company.workContext?.preventionPractices || [] });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compName.trim()) {
      setError('Informe a razão social ou nome da empresa.');
      setStep(1);
      return;
    }
    if (step === 1) {
      setError(null);
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!workContext.sector || (workContext.mainActivity || '').trim().length < 20 || !workContext.employeeRange) {
        setError('Informe ramo, faixa de pessoas e atividade principal com pelo menos 20 caracteres.');
        return;
      }
      setError(null);
      setStep(3);
      return;
    }

    const payload = {
      name: compName.trim(),
      cnpj: compCnpj.trim() || '',
      cnae: compCnae.trim() || '',
      riskGrade: compRiskGrade,
      workContext,
      technicalResponsible: rtName.trim()
        ? { name: rtName.trim(), registry: rtRegistry.trim(), uf: rtUf.trim() }
        : null,
    };

    try {
      setSubmitting(true);
      setError(null);
      if (editingCompany) {
        await put(`/organizations/${editingCompany.id}`, payload);
        showToast('Dados da empresa atualizados.');
      } else {
        await post('/organizations', payload);
        showToast('Empresa cadastrada com sucesso!');
      }
      setModalOpen(false);
      await loadCompanies();
      await onOrganizationsChanged();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar empresa.');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = companies.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.cnpj && c.cnpj.toLowerCase().includes(q)) ||
      (c.cnae && c.cnae.toLowerCase().includes(q))
    );
  });

  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg)', display: 'flex', flexDirection: 'column' }}>
      {/* Barra superior minimalista */}
      <header style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
        <div style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px', height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 8,
              background: 'var(--color-primary)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14,
            }}>
              <i className="fa-solid fa-scale-balanced" aria-hidden="true" />
            </div>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 17, color: 'var(--color-text-primary)', letterSpacing: '-0.02em' }}>
              Equilibra
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {user && (
              <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }} className="hidden sm:inline">
                {user.name}
              </span>
            )}
            {onLogout && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onLogout}
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <i className="fa-solid fa-right-from-bracket mr-1.5" aria-hidden="true" />
                Sair
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Conteúdo centralizado e focado */}
      <main style={{ flex: 1, width: '100%', maxWidth: 960, margin: '0 auto', padding: '52px 24px 72px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 32 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-primary)', margin: '0 0 6px' }}>
              Ambientes de Trabalho
            </p>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, color: 'var(--color-text-primary)', letterSpacing: '-0.025em', margin: 0 }}>
              Selecione uma empresa
            </h1>
            <p style={{ fontSize: 15, color: 'var(--color-text-secondary)', margin: '6px 0 0' }}>
              Acesse o painel NR-1 de uma organização ou cadastre um novo CNPJ.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {canReturnToPanel && onReturnToPanel && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onReturnToPanel}>
                <i className="fa-solid fa-arrow-left mr-1.5" aria-hidden="true" /> Voltar ao painel
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              <i className="fa-solid fa-plus mr-1.5" aria-hidden="true" /> Nova Empresa
            </button>
          </div>
        </div>

        {error && (
          <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2 mb-4">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="alert alert-success text-xs p-3 rounded-lg flex items-center gap-2 mb-4">
            <i className="fa-solid fa-circle-check" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        {/* Busca aparece apenas quando faz sentido (> 3 empresas) */}
        {companies.length > 3 && (
          <div style={{ position: 'relative', marginBottom: 16 }}>
            <i
              className="fa-solid fa-magnifying-glass"
              aria-hidden="true"
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: 'var(--color-text-muted)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              className="input text-xs w-full pl-8"
              placeholder="Filtrar por razão social, CNPJ ou CNAE..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}

        {/* Lista de Empresas em formato diretório executivo */}
        {loading ? (
          <div className="space-y-3">
            <div className="skeleton h-20 rounded-xl" />
            <div className="skeleton h-20 rounded-xl" />
          </div>
        ) : filtered.length === 0 ? (
          <GuidedEmptyState
            icon="fa-building"
            title="Nenhuma empresa encontrada"
            description={
              search.trim()
                ? 'Nenhuma empresa corresponde ao filtro informado.'
                : 'Cadastre sua primeira empresa para gerenciar equipe, setores e pesquisas.'
            }
            primaryAction={
              search.trim()
                ? { label: 'Limpar busca', icon: 'fa-xmark', onClick: () => setSearch('') }
                : { label: 'Nova Empresa', icon: 'fa-plus', onClick: openCreateModal }
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtered.map((c) => {
              const isSelected = c.id === activeOrgId;
              const initials = c.name
                .trim()
                .split(/\s+/)
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'E';

              const metaParts = [
                c.cnpj ? `CNPJ ${c.cnpj}` : null,
                c.cnae ? `CNAE ${c.cnae}` : null,
                `Grau de Risco ${c.riskGrade || 2}`,
                c.technicalResponsible?.name ? `RT: ${c.technicalResponsible.name}` : null,
              ].filter(Boolean);

              return (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    padding: '16px 20px',
                    background: 'var(--color-surface)',
                    borderRadius: 12,
                    border: `1px solid ${isSelected ? 'var(--color-primary-border)' : 'var(--color-border)'}`,
                    boxShadow: 'var(--shadow-xs)',
                    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                    {/* Monograma da empresa */}
                    <div
                      aria-hidden="true"
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 10,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontWeight: 700,
                        letterSpacing: '0.02em',
                        background: c.isPrimary ? 'var(--color-primary-subtle)' : 'var(--color-surface-subtle)',
                        color: c.isPrimary ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                        border: `1px solid ${c.isPrimary ? 'var(--color-primary-border)' : 'var(--color-border)'}`,
                      }}
                    >
                      {initials}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h2
                          style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)', margin: 0 }}
                          className="truncate"
                          title={c.name}
                        >
                          {c.name}
                        </h2>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 500,
                          color: c.isPrimary ? 'var(--color-primary)' : 'var(--color-text-muted)',
                          background: c.isPrimary ? 'var(--color-primary-subtle)' : 'var(--color-surface-subtle)',
                          padding: '1px 8px',
                          borderRadius: 999,
                        }}>
                          {c.isPrimary ? 'Principal' : 'Cliente'}
                        </span>
                      </div>

                      <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '3px 0 0' }} className="truncate">
                        {metaParts.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => openEditModal(c)}
                      title="Editar dados da empresa"
                      aria-label={`Editar ${c.name}`}
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      <i className="fa-solid fa-pen" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onSelectCompany(c.id)}
                    >
                      <span>Abrir</span>
                      <i className="fa-solid fa-arrow-right ml-1.5 text-[11px]" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Atalho discreto para adicionar outra empresa */}
            <button
              type="button"
              onClick={openCreateModal}
              style={{
                marginTop: 6,
                padding: '14px 20px',
                borderRadius: 12,
                border: '1px dashed var(--color-border-strong)',
                background: 'transparent',
                color: 'var(--color-text-secondary)',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                transition: 'border-color 0.15s ease, color 0.15s ease',
              }}
            >
              <i className="fa-solid fa-plus text-[11px]" aria-hidden="true" />
              <span>Cadastrar nova empresa ou filial (CNPJ)</span>
            </button>
          </div>
        )}
      </main>

      {/* Modal Criar / Editar Empresa (2 etapas leves) */}
      {modalOpen && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h2 className="dialog-title text-sm font-bold m-0 text-primary">
                  {editingCompany ? 'Editar Empresa' : 'Cadastrar Nova Empresa'}
                </h2>
                <span className="text-[11px] color-text-muted">
                  {`Etapa ${step} de 3 · ${step === 1 ? 'Identificação' : step === 2 ? 'Contexto do trabalho' : 'Dados técnicos (opcionais)'}`}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="w-full h-1 bg-surface-subtle">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${(step / 3) * 100}%` }}
              />
            </div>

            <form onSubmit={handleSubmit} className="dialog-body space-y-4 pt-4">
              {step === 1 ? (
                <>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">Razão Social / Nome *</label>
                    <input
                      type="text"
                      className="input w-full text-sm"
                      placeholder="Ex: Metalúrgica Beta Ltda"
                      value={compName}
                      onChange={(e) => setCompName(e.target.value)}
                      autoFocus
                      required
                    />
                  </div>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">CNPJ (opcional)</label>
                    <input
                      type="text"
                      className="input w-full text-sm"
                      placeholder="00.000.000/0001-00 ou alfanumérico"
                      value={compCnpj}
                      onChange={(e) => setCompCnpj(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">Grau de Risco (NR-4)</label>
                    <div className="grid grid-cols-4 gap-2">
                      {[1, 2, 3, 4].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setCompRiskGrade(g)}
                          className={`btn btn-xs ${compRiskGrade === g ? 'btn-primary' : 'btn-secondary'}`}
                        >
                          Grau {g}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : step === 2 ? (
                <div className="space-y-4">
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">Ramo de atuação *</label>
                    <select className="input w-full text-sm" value={workContext.sector} onChange={(e) => setWorkContext((current) => ({ ...current, sector: e.target.value }))}>
                      <option value="">Selecione</option>
                      {['Agricultura', 'Comércio', 'Construção', 'Educação', 'Indústria', 'Logística', 'Saúde', 'Serviços', 'Tecnologia', 'Outro'].map((value) => <option key={value}>{value}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">Atividade principal *</label>
                    <textarea className="input w-full text-sm min-h-20" maxLength={500} value={workContext.mainActivity} onChange={(e) => setWorkContext((current) => ({ ...current, mainActivity: e.target.value }))} placeholder="O que as equipes produzem ou fazem? (mínimo 20 caracteres)" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div><label className="label text-xs font-semibold block mb-1.5">Pessoas na empresa *</label><select className="input w-full text-sm" value={workContext.employeeRange} onChange={(e) => setWorkContext((current) => ({ ...current, employeeRange: e.target.value }))}><option value="">Selecione</option>{[['1-19', '1 a 19'], ['20-99', '20 a 99'], ['100-499', '100 a 499'], ['500-999', '500 a 999'], ['1000+', '1.000 ou mais'], ['unknown', 'Não informado']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                    <div><label className="label text-xs font-semibold block mb-1.5">Modelo de trabalho</label><select className="input w-full text-sm" value={workContext.workModel} onChange={(e) => setWorkContext((current) => ({ ...current, workModel: e.target.value }))}><option value="">Selecione, se souber</option>{['Presencial', 'Híbrido', 'Remoto', 'Operação externa', 'Misto entre equipes'].map((value) => <option key={value}>{value}</option>)}</select></div>
                  </div>
                  <div><span className="label text-xs font-semibold block mb-2">Turnos</span><div className="flex flex-wrap gap-2">{['Comercial', 'Diurno', 'Noturno', 'Revezamento', 'Escala variável'].map((value) => { const selected = (workContext.shifts || []).includes(value); return <button type="button" key={value} className={`btn btn-xs ${selected ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={selected} onClick={() => setWorkContext((current) => ({ ...current, shifts: selected ? (current.shifts || []).filter((item) => item !== value) : [...(current.shifts || []), value] }))}>{value}</button>; })}</div></div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><label><span className="label text-xs font-semibold block mb-1.5">Picos sazonais</span><textarea className="input w-full text-xs min-h-16" maxLength={500} value={workContext.seasonality} onChange={(e) => setWorkContext((current) => ({ ...current, seasonality: e.target.value }))} placeholder="Opcional" /></label><label><span className="label text-xs font-semibold block mb-1.5">Mudanças recentes</span><textarea className="input w-full text-xs min-h-16" maxLength={700} value={workContext.recentChanges} onChange={(e) => setWorkContext((current) => ({ ...current, recentChanges: e.target.value }))} placeholder="Opcional" /></label></div>
                  <p className="text-[11px] color-text-muted m-0">Contexto orienta a leitura das pesquisas. Não altera perguntas nem identifica respostas individuais.</p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">CNAE Principal (opcional)</label>
                    <input
                      type="text"
                      className="input w-full text-xs"
                      placeholder="Ex: 2599-3/99"
                      value={compCnae}
                      onChange={(e) => setCompCnae(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="pt-2 border-t border-border space-y-2.5">
                    <span className="text-[11px] font-semibold color-text-secondary block">
                      Responsável Técnico (Opcional — para Dossiê PGR)
                    </span>
                    <input
                      type="text"
                      className="input w-full text-xs"
                      placeholder="Nome completo do RT"
                      value={rtName}
                      onChange={(e) => setRtName(e.target.value)}
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        className="input w-full text-xs col-span-2"
                        placeholder="Registro (CREA / CRM / CRP)"
                        value={rtRegistry}
                        onChange={(e) => setRtRegistry(e.target.value)}
                      />
                      <input
                        type="text"
                        className="input w-full text-xs"
                        placeholder="UF"
                        maxLength={2}
                        value={rtUf}
                        onChange={(e) => setRtUf(e.target.value.toUpperCase())}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="dialog-footer flex justify-between gap-2 pt-3 border-t border-border">
                {step > 1 ? (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setStep((current) => (current - 1) as 1 | 2)}>
                    <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setModalOpen(false)}>
                    Cancelar
                  </button>
                )}
                <button type="submit" className="btn btn-primary btn-xs" disabled={submitting}>
                  {step < 3 ? (
                    <>Continuar <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" /></>
                  ) : submitting ? (
                    'Salvando...'
                  ) : editingCompany ? (
                    'Salvar Alterações'
                  ) : (
                    'Cadastrar Empresa'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
