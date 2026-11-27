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
}

interface CompaniesViewProps {
  activeOrgId: string;
  onSwitchOrg: (orgId: string) => void;
  onOrganizationsChanged: () => Promise<void> | void;
  onNavigate: (route: string) => void;
}

export const CompaniesView: React.FC<CompaniesViewProps> = ({
  activeOrgId,
  onSwitchOrg,
  onOrganizationsChanged,
  onNavigate,
}) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal Criar / Editar (2 etapas leves)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [compName, setCompName] = useState('');
  const [compCnpj, setCompCnpj] = useState('');
  const [compCnae, setCompCnae] = useState('');
  const [compRiskGrade, setCompRiskGrade] = useState(2);
  const [rtName, setRtName] = useState('');
  const [rtRegistry, setRtRegistry] = useState('');
  const [rtUf, setRtUf] = useState('');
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
  }, [activeOrgId]);

  const primaryOrg = companies.find((c) => c.isPrimary) || companies[0];
  const activeOrg = companies.find((c) => c.id === activeOrgId) || primaryOrg;
  const isInClientProfile = Boolean(activeOrg && primaryOrg && activeOrg.id !== primaryOrg.id);

  const showToast = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 4000);
  };

  const openCreateModal = () => {
    if (isInClientProfile) return;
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

    const payload = {
      name: compName.trim(),
      cnpj: compCnpj.trim() || '',
      cnae: compCnae.trim() || '',
      riskGrade: compRiskGrade,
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
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Empresas &amp; Carteira CNPJ</h1>
          <p className="page-subtitle">
            Gerencie sua empresa principal e empresas clientes com isolamento completo de colaboradores, GHEs e relatórios
          </p>
        </div>
        {!isInClientProfile && (
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
            <i className="fa-solid fa-plus mr-1.5" aria-hidden="true" /> Nova Empresa (CNPJ)
          </button>
        )}
      </div>

      {/* Aviso de bloqueio quando dentro do perfil de outra empresa */}
      {isInClientProfile && primaryOrg && (
        <div className="p-4 rounded-xl bg-primary-subtle border border-primary-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <i className="fa-solid fa-building-lock text-primary mt-0.5" aria-hidden="true" />
            <div className="text-xs">
              <div className="font-semibold text-primary">
                Você está operando no perfil de {activeOrg?.name}
              </div>
              <p className="color-text-secondary m-0 mt-0.5">
                Para cadastrar novas empresas na sua carteira, retorne primeiro à empresa principal ({primaryOrg.name}).
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-xs flex-shrink-0"
            onClick={() => onSwitchOrg(primaryOrg.id)}
          >
            <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar para empresa principal
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="alert alert-success text-xs p-3 rounded-lg flex items-center gap-2">
          <i className="fa-solid fa-circle-check" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="stat-card">
          <div className="stat-card-icon" style={{ backgroundColor: 'var(--color-primary-subtle)', color: 'var(--color-primary)', borderColor: 'var(--color-primary-border)' }}>
            <i className="fa-solid fa-building" aria-hidden="true" />
          </div>
          <div>
            <div className="stat-card-value">{companies.length}</div>
            <div className="stat-card-label">Empresas na Carteira</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-icon" style={{ backgroundColor: 'var(--color-surface-subtle)', color: 'var(--color-text-secondary)' }}>
            <i className="fa-solid fa-id-card" aria-hidden="true" />
          </div>
          <div>
            <div className="stat-card-value">{companies.filter((c) => Boolean(c.cnpj)).length}</div>
            <div className="stat-card-label">Com CNPJ Informado</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-icon" style={{ backgroundColor: 'var(--color-success-bg)', color: 'var(--color-success)', borderColor: 'var(--color-success-border)' }}>
            <i className="fa-solid fa-user-doctor" aria-hidden="true" />
          </div>
          <div>
            <div className="stat-card-value" style={{ color: 'var(--color-success)' }}>
              {companies.filter((c) => Boolean(c.technicalResponsible?.name)).length}
            </div>
            <div className="stat-card-label">Com Responsável Técnico</div>
          </div>
        </div>
      </div>

      {/* Busca */}
      <div className="toolbar">
        <div className="text-xs color-text-secondary font-medium">
          Mostrando {filtered.length} {filtered.length === 1 ? 'empresa' : 'empresas'}
        </div>
        <div className="toolbar-search relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs color-text-muted pointer-events-none" aria-hidden="true" style={{ transform: 'translateY(-50%)' }} />
          <input
            type="text"
            className="input text-xs w-full pl-8"
            placeholder="Buscar por nome, CNPJ ou CNAE..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Lista de Empresas */}
      {loading ? (
        <div className="skeleton h-48 rounded-xl" />
      ) : filtered.length === 0 ? (
        <GuidedEmptyState
          icon="fa-building"
          title="Nenhuma empresa encontrada"
          description={
            search.trim()
              ? 'Nenhuma empresa corresponde ao filtro informado.'
              : 'Cadastre as empresas clientes ou filiais para gerenciar equipes e coletas de forma isolada.'
          }
          primaryAction={
            search.trim()
              ? { label: 'Limpar busca', icon: 'fa-xmark', onClick: () => setSearch('') }
              : !isInClientProfile
                ? { label: 'Nova Empresa', icon: 'fa-plus', onClick: openCreateModal }
                : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const isActive = c.id === activeOrg?.id;
            return (
              <div
                key={c.id}
                className={`card p-5 bg-surface border space-y-3 flex flex-col justify-between ${
                  isActive ? 'border-primary ring-2 ring-primary/15' : 'border-border'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className={`badge text-[10px] ${c.isPrimary ? 'badge-primary' : 'badge-neutral'}`}>
                          {c.isPrimary ? 'Principal' : 'Cliente'}
                        </span>
                        <span className="badge badge-neutral text-[10px]">GR {c.riskGrade || 2}</span>
                        {isActive && <span className="badge badge-success text-[10px]">Ativa</span>}
                      </div>
                      <h3 className="font-semibold text-sm color-text-primary m-0 truncate" title={c.name}>
                        {c.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => openEditModal(c)}
                      title="Editar dados da empresa"
                      aria-label={`Editar ${c.name}`}
                    >
                      <i className="fa-solid fa-pen text-[11px]" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="text-[11px] color-text-secondary space-y-1">
                    <div>
                      <strong>CNPJ:</strong> {c.cnpj || 'Não informado'}
                    </div>
                    <div>
                      <strong>CNAE:</strong> {c.cnae || 'Não informado'}
                    </div>
                  </div>

                  {c.technicalResponsible?.name && (
                    <div className="text-[11px] color-text-secondary bg-surface-subtle p-2.5 rounded-lg border border-border">
                      RT: <strong>{c.technicalResponsible.name}</strong>
                      {c.technicalResponsible.registry ? ` (${c.technicalResponsible.registry}${c.technicalResponsible.uf ? ` / ${c.technicalResponsible.uf}` : ''})` : ''}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-border flex gap-2">
                  {isActive ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs w-full"
                      onClick={() => onNavigate('organizacao')}
                    >
                      <i className="fa-solid fa-users-gear mr-1.5" aria-hidden="true" /> Gerenciar Equipe &amp; GHEs
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-xs w-full"
                      onClick={() => onSwitchOrg(c.id)}
                    >
                      <i className="fa-solid fa-arrow-right-to-bracket mr-1.5" aria-hidden="true" /> Entrar no Workspace
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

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
                  {step === 1 ? 'Etapa 1 de 2 · Dados da Empresa' : 'Etapa 2 de 2 · CNAE & Responsável Técnico (opcional)'}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="w-full h-1 bg-surface-subtle">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: step === 1 ? '50%' : '100%' }}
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
                      placeholder="00.000.000/0001-00"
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
                {step === 2 ? (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setStep(1)}>
                    <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setModalOpen(false)}>
                    Cancelar
                  </button>
                )}
                <button type="submit" className="btn btn-primary btn-xs" disabled={submitting}>
                  {step === 1 ? (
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
