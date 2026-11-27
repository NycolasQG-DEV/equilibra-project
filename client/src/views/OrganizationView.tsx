import React, { useEffect, useState } from 'react';
import { get, post, put, del } from '../core/api';
import type { Member, Group } from '../../../types';

export const OrganizationView: React.FC = () => {
  const [tab, setTab] = useState<'people' | 'groups' | 'companies'>('people');
  const [members, setMembers] = useState<Member[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal de Membro (2 etapas)
  const [memberModal, setMemberModal] = useState(false);
  const [memberStep, setMemberStep] = useState<1 | 2>(1);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState('');
  const [memberDept, setMemberDept] = useState('');
  const [memberGroupIds, setMemberGroupIds] = useState<string[]>([]);
  const [memberSubmitting, setMemberSubmitting] = useState(false);

  // Modal de Grupo / GHE
  const [groupModal, setGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupGheCode, setGroupGheCode] = useState('');
  const [groupSector, setGroupSector] = useState('');
  const [groupSubmitting, setGroupSubmitting] = useState(false);

  // Modal de Empresa Cliente (CNPJ) (2 etapas)
  const [companyModal, setCompanyModal] = useState(false);
  const [companyStep, setCompanyStep] = useState<1 | 2>(1);
  const [compName, setCompName] = useState('');
  const [compCnpj, setCompCnpj] = useState('');
  const [compCnae, setCompCnae] = useState('');
  const [compRiskGrade, setCompRiskGrade] = useState(2);
  const [rtName, setRtName] = useState('');
  const [rtRegistry, setRtRegistry] = useState('');
  const [rtUf, setRtUf] = useState('');
  const [compSubmitting, setCompSubmitting] = useState(false);

  // Busca
  const [search, setSearch] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [membersRes, groupsRes, orgsRes] = await Promise.allSettled([
        get<Member[]>('/members'),
        get<Group[]>('/groups'),
        get<any[]>('/organizations'),
      ]);

      if (membersRes.status === 'fulfilled' && Array.isArray(membersRes.value)) {
        setMembers(membersRes.value);
      }
      if (groupsRes.status === 'fulfilled' && Array.isArray(groupsRes.value)) {
        setGroups(groupsRes.value);
      }
      if (orgsRes.status === 'fulfilled' && Array.isArray(orgsRes.value)) {
        setCompanies(orgsRes.value);
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar organização.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showSuccess = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 4000);
  };

  const openMemberModal = () => {
    setError(null);
    setMemberStep(1);
    setMemberGroupIds(groups.length > 0 ? [groups[0].id] : []);
    setMemberModal(true);
  };

  const openCompanyModal = () => {
    setError(null);
    setCompanyStep(1);
    setCompanyModal(true);
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !memberEmail.trim()) {
      setError('Informe nome e e-mail do colaborador.');
      setMemberStep(1);
      return;
    }
    if (memberStep === 1) {
      setError(null);
      setMemberStep(2);
      return;
    }
    try {
      setMemberSubmitting(true);
      setError(null);
      await post('/members', {
        name: memberName.trim(),
        email: memberEmail.trim(),
        role: memberRole.trim() || undefined,
        department: memberDept.trim() || undefined,
        groupIds: memberGroupIds,
      });
      showSuccess('Colaborador adicionado com sucesso!');
      setMemberModal(false);
      setMemberStep(1);
      setMemberName(''); setMemberEmail(''); setMemberRole(''); setMemberDept(''); setMemberGroupIds([]);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Erro ao criar colaborador.');
    } finally {
      setMemberSubmitting(false);
    }
  };

  const handleDeleteMember = async (id: string) => {
    try {
      setError(null);
      await del(`/members/${id}`);
      showSuccess('Colaborador removido.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Erro ao remover colaborador.');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    try {
      setGroupSubmitting(true);
      setError(null);
      await post('/groups', {
        name: groupName.trim(),
        gheCode: groupGheCode.trim() || undefined,
        sector: groupSector.trim() || undefined,
      });
      showSuccess('Setor / GHE criado com sucesso!');
      setGroupModal(false);
      setGroupName('');
      setGroupGheCode('');
      setGroupSector('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Erro ao criar setor / GHE.');
    } finally {
      setGroupSubmitting(false);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compName.trim()) {
      setError('Informe o nome ou razão social da empresa.');
      setCompanyStep(1);
      return;
    }
    if (companyStep === 1) {
      setError(null);
      setCompanyStep(2);
      return;
    }
    try {
      setCompSubmitting(true);
      setError(null);
      await post('/organizations', {
        name: compName.trim(),
        cnpj: compCnpj.trim() || undefined,
        cnae: compCnae.trim() || undefined,
        riskGrade: compRiskGrade,
        technicalResponsible: rtName.trim()
          ? { name: rtName.trim(), registry: rtRegistry.trim(), uf: rtUf.trim() }
          : undefined,
      });
      showSuccess('Empresa cliente cadastrada! Troque de empresa no menu inferior da barra lateral.');
      setCompanyModal(false);
      setCompanyStep(1);
      setCompName(''); setCompCnpj(''); setCompCnae(''); setCompRiskGrade(2);
      setRtName(''); setRtRegistry(''); setRtUf('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Erro ao cadastrar empresa cliente.');
    } finally {
      setCompSubmitting(false);
    }
  };

  const toggleMemberGroup = (gid: string) => {
    setMemberGroupIds((prev) =>
      prev.includes(gid) ? prev.filter((id) => id !== gid) : [...prev, gid]
    );
  };

  const filteredMembers = members.filter(
    (m) =>
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      (m.email && m.email.toLowerCase().includes(search.toLowerCase())) ||
      (m.department && m.department.toLowerCase().includes(search.toLowerCase()))
  );

  const filteredGroups = groups.filter((g) =>
    g.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Organização & Mapeamento da Força de Trabalho</h1>
          <p className="page-subtitle">
            Base de colaboradores e setores para garantir quórum amostral válido nos ciclos de escuta
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={openCompanyModal}
          >
            <i className="fa-solid fa-building mr-1" aria-hidden="true" /> Nova Empresa (CNPJ)
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setGroupModal(true)}
          >
            <i className="fa-solid fa-plus mr-1" aria-hidden="true" /> Novo Setor / GHE
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={openMemberModal}
          >
            <i className="fa-solid fa-user-plus mr-1" aria-hidden="true" /> Adicionar Colaborador
          </button>
        </div>
      </div>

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

      {/* Stats rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="stat-card">
          <div className="stat-card-icon" style={{ backgroundColor: 'var(--color-primary-subtle)', color: 'var(--color-primary)', borderColor: 'var(--color-primary-border)' }}>
            <i className="fa-solid fa-users" aria-hidden="true" />
          </div>
          <div>
            <div className="stat-card-value">{members.length}</div>
            <div className="stat-card-label">Colaboradores Mapeados</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-icon" style={{ backgroundColor: 'var(--color-surface-subtle)', color: 'var(--color-text-secondary)' }}>
            <i className="fa-solid fa-layer-group" aria-hidden="true" />
          </div>
          <div>
            <div className="stat-card-value">{groups.length}</div>
            <div className="stat-card-label">Setores / Grupos de Risco</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-icon" style={{ backgroundColor: 'var(--color-success-bg)', color: 'var(--color-success)', borderColor: 'var(--color-success-border)' }}>
            <i className="fa-solid fa-shield-halved" aria-hidden="true" />
          </div>
          <div>
            <div className="stat-card-value" style={{ color: 'var(--color-success)' }}>
              {groups.filter((g) => (g.memberIds?.length || 0) >= 5).length}
            </div>
            <div className="stat-card-label">Setores com quórum mínimo (≥ 5)</div>
          </div>
        </div>
      </div>

      {/* Toolbar: Tabs & Busca */}
      <div className="toolbar">
        <div className="filter-tabs" role="tablist">
          {(['people', 'groups', 'companies'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`filter-tab ${tab === t ? 'active' : ''}`}
              onClick={() => setTab(t)}
            >
              <i
                className={`fa-solid ${t === 'people' ? 'fa-users' : t === 'groups' ? 'fa-layer-group' : 'fa-building'} mr-1.5`}
                aria-hidden="true"
              />
              {t === 'people'
                ? `Colaboradores (${members.length})`
                : t === 'groups'
                  ? `Setores & GHEs (${groups.length})`
                  : `Empresas Clientes (${companies.length})`}
            </button>
          ))}
        </div>
        <div className="toolbar-search relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs color-text-muted pointer-events-none" aria-hidden="true" style={{ transform: 'translateY(-50%)' }} />
          <input
            type="text"
            className="input text-xs w-full pl-8"
            placeholder={tab === 'people' ? 'Buscar colaborador ou setor...' : 'Buscar setor...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Conteúdo das Tabs */}
      {loading ? (
        <div className="skeleton h-64 rounded-xl" />
      ) : tab === 'companies' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {companies.map((c) => (
            <div key={c.id} className="card p-5 bg-surface border border-border space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-sm color-text-primary m-0">{c.name}</h3>
                  <span className="text-[11px] color-text-muted block">
                    CNPJ: {c.cnpj || 'Não informado'} {c.cnae ? `• CNAE ${c.cnae}` : ''}
                  </span>
                </div>
                <span className="badge badge-neutral text-[10px]">GR {c.riskGrade || 2}</span>
              </div>
              {c.technicalResponsible?.name && (
                <div className="text-[11px] color-text-secondary bg-surface-subtle p-2 rounded border border-border">
                  RT: <strong>{c.technicalResponsible.name}</strong> ({c.technicalResponsible.registry || '-'} / {c.technicalResponsible.uf || '-'})
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-xs w-full"
                onClick={() => {
                  localStorage.setItem('equilibra_org_id', c.id);
                  window.location.reload();
                }}
              >
                <i className="fa-solid fa-arrow-right-to-bracket mr-1" aria-hidden="true" /> Abrir Workspace
              </button>
            </div>
          ))}
        </div>
      ) : tab === 'people' ? (
        /* Tab: Colaboradores */
        filteredMembers.length === 0 ? (
          <div className="card p-10 text-center bg-surface">
            <i className="fa-solid fa-users text-4xl color-text-muted mb-3" aria-hidden="true" />
            <h3 className="font-semibold text-sm mb-1">Nenhum colaborador encontrado</h3>
            <p className="text-xs color-text-secondary mb-3">
              {search
                ? 'Ajuste os termos da busca.'
                : 'Adicione colaboradores individualmente ou importe uma planilha CSV.'}
            </p>
            {!search && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setMemberModal(true)}
              >
                <i className="fa-solid fa-user-plus mr-1" aria-hidden="true" /> Adicionar Primeiro Colaborador
              </button>
            )}
          </div>
        ) : (
          <div className="card overflow-hidden border border-border">
            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>E-mail</th>
                    <th>Função / Setor</th>
                    <th>Grupos</th>
                    <th className="text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((m) => {
                    const memberGroupNames = (m.groupIds || [])
                      .map((gid) => groups.find((g) => g.id === gid)?.name)
                      .filter(Boolean);
                    return (
                      <tr key={m.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-subtle text-primary text-xs font-bold flex items-center justify-center uppercase">
                              {m.name.charAt(0)}
                            </div>
                            <span className="font-semibold text-xs">{m.name}</span>
                          </div>
                        </td>
                        <td><span className="text-xs color-text-secondary">{m.email}</span></td>
                        <td>
                          <div className="text-xs">
                            {m.role && <span className="font-medium">{m.role}</span>}
                            {m.department && <span className="color-text-muted"> · {m.department}</span>}
                          </div>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {memberGroupNames.length > 0
                              ? memberGroupNames.map((gn, i) => (
                                  <span key={i} className="badge badge-primary text-[10px]">
                                    {gn}
                                  </span>
                                ))
                              : <span className="badge badge-neutral text-[10px]">Sem setor</span>}
                          </div>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs text-danger"
                            onClick={() => handleDeleteMember(m.id)}
                            title="Remover colaborador"
                          >
                            <i className="fa-solid fa-user-minus" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        /* Tab: Setores / Grupos */
        filteredGroups.length === 0 ? (
          <div className="card p-10 text-center bg-surface">
            <i className="fa-solid fa-layer-group text-4xl color-text-muted mb-3" aria-hidden="true" />
            <h3 className="font-semibold text-sm mb-1">Nenhum setor encontrado</h3>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setGroupModal(true)}>
              <i className="fa-solid fa-plus mr-1" aria-hidden="true" /> Criar Primeiro Setor
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredGroups.map((g) => {
              const memberCount = g.memberIds?.length || 0;
              const quorumOk = memberCount >= 5;
              return (
                <div key={g.id} className="card p-4 bg-surface border border-border">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-bold text-sm text-primary">{g.name}</h3>
                    <span
                      className={`badge ${quorumOk ? 'badge-success' : 'badge-warning'} text-[10px]`}
                    >
                      {quorumOk ? '✓ Quórum OK' : 'Abaixo do quórum'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs color-text-secondary mb-2">
                    <i className="fa-solid fa-users" aria-hidden="true" />
                    <span>{memberCount} {memberCount === 1 ? 'colaborador' : 'colaboradores'}</span>
                  </div>
                  <p className="text-[11px] color-text-muted">
                    {quorumOk
                      ? 'Este setor possui quórum suficiente para garantir a anonimização nas escutas.'
                      : `Mínimo de 5 necessário. Faltam ${Math.max(0, 5 - memberCount)} colaboradores para garantir o sigilo estatístico.`}
                  </p>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Modal de Novo Colaborador (2 etapas leves) */}
      {memberModal && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h2 className="dialog-title text-sm font-bold m-0 text-primary">Adicionar Colaborador</h2>
                <span className="text-[11px] color-text-muted">
                  {memberStep === 1 ? 'Etapa 1 de 2 · Identificação' : 'Etapa 2 de 2 · Cargo & Grupos (opcional)'}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMemberModal(false)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="w-full h-1 bg-surface-subtle">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: memberStep === 1 ? '50%' : '100%' }}
              />
            </div>
            <form onSubmit={handleCreateMember} className="dialog-body space-y-4 pt-4">
              {memberStep === 1 ? (
                <>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">Nome Completo *</label>
                    <input
                      type="text"
                      className="input w-full text-sm"
                      placeholder="Ex: Maria Silva"
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      autoFocus
                      required
                    />
                  </div>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">E-mail de Contato *</label>
                    <input
                      type="email"
                      className="input w-full text-sm"
                      placeholder="maria@empresa.com.br"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      required
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="label text-xs font-semibold block mb-1.5">Função / Cargo</label>
                      <input
                        type="text"
                        className="input w-full text-xs"
                        placeholder="Ex: Analista de RH"
                        value={memberRole}
                        onChange={(e) => setMemberRole(e.target.value)}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label className="label text-xs font-semibold block mb-1.5">Departamento</label>
                      <input
                        type="text"
                        className="input w-full text-xs"
                        placeholder="Ex: Recursos Humanos"
                        value={memberDept}
                        onChange={(e) => setMemberDept(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="label text-xs font-semibold block mb-1.5">Incluir nos Setores / GHEs</label>
                    <div className="flex flex-wrap gap-2">
                      {groups.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          className={`btn btn-xs ${memberGroupIds.includes(g.id) ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => toggleMemberGroup(g.id)}
                        >
                          {memberGroupIds.includes(g.id) && <i className="fa-solid fa-check mr-1 text-[10px]" aria-hidden="true" />}
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <div className="dialog-footer flex justify-between gap-2 pt-3 border-t border-border">
                {memberStep === 2 ? (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setMemberStep(1)}>
                    <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setMemberModal(false)}>
                    Cancelar
                  </button>
                )}
                <button type="submit" className="btn btn-primary btn-xs" disabled={memberSubmitting}>
                  {memberStep === 1 ? (
                    <>Continuar <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" /></>
                  ) : memberSubmitting ? (
                    'Salvando...'
                  ) : (
                    'Concluir Cadastro'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Novo Setor */}
      {groupModal && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header flex items-center justify-between pb-3 border-b border-border">
              <h2 className="dialog-title text-sm font-bold m-0 text-primary">Criar Setor / Grupo de Risco</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGroupModal(false)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleCreateGroup} className="dialog-body space-y-4 pt-4">
              <div>
                <label className="label text-xs font-semibold block mb-1.5">Nome do Setor / GHE *</label>
                <input
                  type="text"
                  className="input w-full text-sm"
                  placeholder="Ex: GHE-01 Soldagem / Administrativo"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label text-xs font-semibold block mb-1.5">Código GHE (opcional)</label>
                  <input type="text" className="input w-full text-xs" placeholder="Ex: GHE-01" value={groupGheCode} onChange={(e) => setGroupGheCode(e.target.value)} />
                </div>
                <div>
                  <label className="label text-xs font-semibold block mb-1.5">Setor (opcional)</label>
                  <input type="text" className="input w-full text-xs" placeholder="Ex: Produção" value={groupSector} onChange={(e) => setGroupSector(e.target.value)} />
                </div>
              </div>
              <div className="p-3 rounded-lg bg-primary-subtle border border-primary-border text-[11px] color-text-secondary flex items-start gap-2">
                <i className="fa-solid fa-shield-halved text-primary mt-0.5" aria-hidden="true" />
                <span>O setor precisa de no mínimo 5 colaboradores para exibir recortes no relatório, preservando o sigilo estatístico.</span>
              </div>
              <div className="dialog-footer flex justify-end gap-2 pt-3 border-t border-border">
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => setGroupModal(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary btn-xs" disabled={groupSubmitting}>
                  {groupSubmitting ? 'Criando...' : 'Criar Setor / GHE'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Nova Empresa Cliente (2 etapas leves) */}
      {companyModal && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md">
            <div className="dialog-header flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h2 className="dialog-title text-sm font-bold m-0 text-primary">Cadastrar Empresa Cliente</h2>
                <span className="text-[11px] color-text-muted">
                  {companyStep === 1 ? 'Etapa 1 de 2 · Dados da Empresa' : 'Etapa 2 de 2 · CNAE & Responsável Técnico (opcional)'}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCompanyModal(false)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="w-full h-1 bg-surface-subtle">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: companyStep === 1 ? '50%' : '100%' }}
              />
            </div>
            <form onSubmit={handleCreateCompany} className="dialog-body space-y-4 pt-4">
              {companyStep === 1 ? (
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
                {companyStep === 2 ? (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setCompanyStep(1)}>
                    <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => setCompanyModal(false)}>
                    Cancelar
                  </button>
                )}
                <button type="submit" className="btn btn-primary btn-xs" disabled={compSubmitting}>
                  {companyStep === 1 ? (
                    <>Continuar <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" /></>
                  ) : compSubmitting ? (
                    'Salvando...'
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
