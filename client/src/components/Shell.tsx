import React from 'react';

interface OrgSummary {
  id: string;
  name: string;
  cnpj?: string;
}

interface ShellProps {
  currentRoute: string;
  user?: { name: string; email: string; companyName: string; role?: string; avatarUrl?: string | null } | null;
  organizations?: OrgSummary[];
  activeOrgId?: string;
  onSwitchOrg?: (orgId: string) => void;
  children: React.ReactNode;
  onNavigate: (route: string) => void;
  onLogout: () => void;
}

export const Shell: React.FC<ShellProps> = ({
  currentRoute,
  user,
  organizations = [],
  activeOrgId = '',
  onSwitchOrg,
  children,
  onNavigate,
  onLogout,
}) => {
  const navItems = [
    { id: 'hoje', label: 'Hoje', icon: 'fa-house', description: 'Visão Geral & Próximos Passos' },
    { id: 'organizacao', label: 'Empresas & GHEs', icon: 'fa-building-user', description: 'CNPJs, GHEs e Colaboradores' },
    { id: 'pesquisas', label: 'Pesquisas', icon: 'fa-clipboard-list', description: 'Ciclos de Escuta COPSOQ-BR' },
    { id: 'resultados', label: 'Diagnóstico & IA', icon: 'fa-chart-pie', description: 'Relatórios & Hipóteses' },
    { id: 'riscos', label: 'Riscos NR-1', icon: 'fa-shield-halved', description: 'Matriz 5×5, PGR & Evidências AEP' },
    { id: 'acoes', label: 'Plano de Ação', icon: 'fa-list-check', description: 'Medidas 5W2H & Dossiê' },
    { id: 'planos', label: 'Planos & Assinatura', icon: 'fa-credit-card', description: 'Mercado Pago & Quotas' },
    { id: 'configuracoes', label: 'Configurações', icon: 'fa-gear', description: 'Conta, RT & LGPD' },
  ];

  const initials = user?.name
    ? user.name
      .trim()
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase()
    : 'G';

  return (
    <div className="shell-layout">
      {/* Sidebar Lateral */}
        <aside className="shell-sidebar" aria-label="Menu principal">
          {/* Brand */}
          <div className="shell-brand">
            <div className="shell-brand-icon-wrap">
              <i className="fa-solid fa-scale-balanced shell-brand-icon" aria-hidden="true" />
            </div>
            <div className="shell-brand-info">
              <span className="shell-brand-title">Equilibra</span>
              <span className="shell-brand-sub">SST &amp; Riscos NR-1</span>
            </div>
          </div>

          {/* Seletor Multi-Empresa */}
          {organizations.length > 0 && onSwitchOrg && (
            <div className="px-3 pb-2">
              <label htmlFor="org-switcher" className="text-[10px] font-semibold uppercase tracking-wider color-text-muted block mb-1">
                Empresa ativa
              </label>
              <select
                id="org-switcher"
                className="input w-full text-xs"
                value={activeOrgId || organizations[0]?.id || ''}
                onChange={(e) => onSwitchOrg(e.target.value)}
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}{org.cnpj ? ` (${org.cnpj.slice(0, 8)})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Nav */}
          <nav className="shell-nav" aria-label="Navegação principal">
            {navItems.map((item) => {
              const isActive = currentRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`shell-nav-link ${isActive ? 'active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                  title={item.description}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <i className={`fa-solid ${item.icon} shell-nav-icon`} aria-hidden="true" />
                  <span className="shell-nav-label">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Footer do Sidebar */}
          <div className="shell-sidebar-footer">
            <div className="shell-user-card">
                <div className="shell-user-avatar" aria-hidden="true">
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.name || 'Foto de perfil'} />
                  ) : (
                    initials
                  )}
                </div>
                <div className="shell-user-details">
                  <span className="shell-user-name" title={user?.name}>{user?.name || 'Gestor'}</span>
                  <span className="shell-user-company" title={user?.companyName}>
                    {user?.companyName || 'Empresa'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="shell-logout-btn"
                onClick={onLogout}
                title="Sair do sistema"
                aria-label="Sair"
              >
                <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
              </button>
            </div>
        </aside>

        {/* Conteúdo Principal */}
          <main className="shell-content" id="main-content">
            <div className="shell-viewport">{children}</div>
          </main>
        </div>
        );
};
