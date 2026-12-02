import React, { useEffect, useState } from 'react';
import { get, post, put, del } from '../core/api';
import { GuidedEmptyState } from '../components/GuidedEmptyState';
import { ImportMembersModal } from './ImportMembersModal';
import type { Member, Group } from '../../../types';

export const OrganizationView: React.FC<{ role?: string }> = ({ role }) => {
  const canManage = !role || role === 'owner';
  const [tab, setTab] = useState<'people' | 'groups'>('people');
  const [members, setMembers] = useState<Member[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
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
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberSubmitting, setMemberSubmitting] = useState(false);

  // Modal de Grupo / GHE
  const [groupModal, setGroupModal] = useState(false);
  const [importModal, setImportModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupGheCode, setGroupGheCode] = useState('');
  const [groupSector, setGroupSector] = useState('');
  const [groupSubmitting, setGroupSubmitting] = useState(false);

  // Busca
  const [search, setSearch] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [membersRes, groupsRes] = await Promise.allSettled([
        get<Member[]>('/members'),
        get<Group[]>('/groups'),
      ]);

      if (membersRes.status === 'fulfilled' && Array.isArray(membersRes.value)) {
        setMembers(membersRes.value);
      }
      if (groupsRes.status === 'fulfilled' && Array.isArray(groupsRes.value)) {
        setGroups(groupsRes.value);
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar equipe e setores.');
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
    setEditingMemberId(null);
    setMemberName('');
    setMemberEmail('');
    setMemberRole('');
    setMemberDept('');
    setMemberStep(1);
    setMemberGroupIds(groups.length > 0 ? [groups[0].id] : []);
    setMemberModal(true);
  };

  const openEditMemberModal = (member: Member) => {
    setError(null);
    setEditingMemberId(member.id);
    setMemberName(member.name || '');
    setMemberEmail(member.email || '');
    setMemberRole(member.role || '');
    setMemberDept(member.department || '');
    setMemberGroupIds(
      groups.filter((group) => group.memberIds?.includes(member.id)).map((group) => group.id)
    );
    setMemberStep(1);
    setMemberModal(true);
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
      const payload = {
        name: memberName.trim(),
        email: memberEmail.trim(),
        role: memberRole.trim(),
        department: memberDept.trim(),
        groupIds: memberGroupIds,
      };
      if (editingMemberId) {
        await put(`/members/${editingMemberId}`, payload);
        showSuccess('Colaborador atualizado.');
      } else {
        await post('/members', payload);
        showSuccess('Colaborador adicionado com sucesso!');
      }
      setMemberModal(false);
      setEditingMemberId(null);
      setMemberStep(1);
      setMemberName('');
      setMemberEmail('');
      setMemberRole('');
      setMemberDept('');
      setMemberGroupIds([]);
      await loadData();
    } catch (err: any) {
      setError(err?.message || (editingMemberId ? 'Erro ao atualizar colaborador.' : 'Erro ao criar colaborador.'));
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
          <h1 className="page-title">Equipe e Setores</h1>
          <p className="page-subtitle">
            Cadastre colaboradores e organize os setores ou GHEs da empresa ativa.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'groups' ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setGroupModal(true)}
              >
                <i className="fa-solid fa-plus mr-1" aria-hidden="true" /> Novo Setor / GHE
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-tour="import-sheet"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setImportModal(true)}
                >
                  <i className="fa-solid fa-file-excel mr-1" aria-hidden="true" /> Importar Planilha
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={openMemberModal}
                  data-tour="add-member"
                >
                  <i className="fa-solid fa-user-plus mr-1" aria-hidden="true" /> Adicionar Colaborador
                </button>
              </>
            )}
          </div>
        )}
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
          {(['people', 'groups'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`filter-tab ${tab === t ? 'active' : ''}`}
              onClick={() => setTab(t)}
            >
              <i
                className={`fa-solid ${t === 'people' ? 'fa-users' : 'fa-layer-group'} mr-1.5`}
                aria-hidden="true"
              />
              {t === 'people' ? `Colaboradores (${members.length})` : `Setores & GHEs (${groups.length})`}
            </button>
          ))}
        </div>
        <div className="toolbar-search relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs color-text-muted pointer-events-none" aria-hidden="true" style={{ transform: 'translateY(-50%)' }} />
          <input
            type="text"
            className="input text-xs w-full pl-8"
            placeholder={tab === 'people' ? 'Buscar colaborador ou setor...' : 'Buscar setor ou GHE...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Conteúdo das Tabs */}
      {loading ? (
        <div className="skeleton h-64 rounded-xl" />
      ) : tab === 'people' ? (
        filteredMembers.length === 0 ? (
          search ? (
            <div className="card p-10 text-center bg-surface border border-border">
              <i className="fa-solid fa-magnifying-glass text-3xl color-text-muted mb-3" aria-hidden="true" />
              <h3 className="font-semibold text-sm mb-1">Nenhum colaborador encontrado</h3>
              <p className="text-xs color-text-secondary m-0">Ajuste os termos da busca.</p>
            </div>
          ) : (
            <GuidedEmptyState
              icon="fa-users"
              title="Cadastre os primeiros colaboradores"
              description="Adicione as pessoas que participarão das escutas. Com 5 ou mais em cada setor, os relatórios são anonimizados automaticamente."
              hint="Dica: comece pelo setor com maior exposição a risco."
              primaryAction={
                canManage
                  ? {
                      label: 'Adicionar Colaborador',
                      icon: 'fa-user-plus',
                      onClick: openMemberModal,
                    }
                  : undefined
              }
              secondaryAction={
                canManage
                  ? {
                      label: 'Importar Planilha (.xlsx / .csv)',
                      onClick: () => setImportModal(true),
                    }
                  : undefined
              }
            />
          )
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
                    {canManage && <th className="text-right">Ações</th>}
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
                        {canManage && (
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => openEditMemberModal(m)}
                              title="Editar colaborador"
                              aria-label={`Editar ${m.name}`}
                            >
                              <i className="fa-solid fa-pen" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs text-danger"
                              onClick={() => handleDeleteMember(m.id)}
                              title="Remover colaborador"
                              aria-label={`Remover ${m.name}`}
                            >
                              <i className="fa-solid fa-user-minus" aria-hidden="true" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredGroups.length === 0 ? (
        <GuidedEmptyState
          icon="fa-layer-group"
          title="Crie seus setores ou GHEs"
          description="Setores e Grupos Homogêneos de Exposição segmentam os resultados mantendo o anonimato de cada pessoa."
          hint="Mínimo de 5 colaboradores por setor para garantir sigilo estatístico."
          primaryAction={
            canManage
              ? {
                  label: 'Criar Setor / GHE',
                  icon: 'fa-plus',
                  onClick: () => setGroupModal(true),
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGroups.map((g) => {
            const memberCount = g.memberIds?.length || 0;
            const quorumOk = memberCount >= 5;
            return (
              <div key={g.id} className="card p-4 bg-surface border border-border">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-primary">{g.name}</h3>
                  <span className={`badge ${quorumOk ? 'badge-success' : 'badge-warning'} text-[10px]`}>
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
      )}

      {/* Modal de Novo Colaborador (2 etapas leves) */}
      {memberModal && (
        <div className="dialog-overlay" role="dialog" aria-modal="true">
          <div className="dialog-box max-w-md" data-tour="member-modal-box">
            <div className="dialog-header flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h2 className="dialog-title text-sm font-bold m-0 text-primary">{editingMemberId ? 'Editar Colaborador' : 'Adicionar Colaborador'}</h2>
                <span className="text-[11px] color-text-muted">
                  {memberStep === 1 ? 'Etapa 1 de 2 · Identificação' : 'Etapa 2 de 2 · Cargo & Grupos'}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMemberModal(false)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="app-progress-track is-compact" role="progressbar" aria-label="Etapa de cadastro do colaborador" aria-valuemin={0} aria-valuemax={100} aria-valuenow={memberStep === 1 ? 50 : 100}>
              <div
                className="app-progress-fill"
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
                    editingMemberId ? 'Salvar alterações' : 'Concluir Cadastro'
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

      <ImportMembersModal
        open={importModal}
        onClose={() => setImportModal(false)}
        onImported={({ imported, groupsCreated }) => {
          setImportModal(false);
          setError(null);
          setSuccess(
            `${imported} colaborador(es) importado(s) com sucesso${
              groupsCreated ? ` e ${groupsCreated} setor(es) criado(s)` : ''
            }.`
          );
          void loadData();
        }}
      />
    </div>
  );
};
