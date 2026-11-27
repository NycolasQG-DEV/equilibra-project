import React, { useEffect, useRef, useState } from 'react';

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
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const footerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!orgMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (footerRef.current && !footerRef.current.contains(e.target as Node)) {
        setOrgMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOrgMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [orgMenuOpen]);

  const navItems = [
    { id: 'hoje', label: 'Hoje', icon: 'fa-house', description: 'Visão Geral & Próximos Passos' },
    { id: 'organizacao', label: 'Empresas & GHEs', icon: 'fa-building-user', description: 'CNPJs, GHEs e Colaboradores' },
    { id: 'pesquisas', label: 'Pesquisas', icon: 'fa-clipboard-list', description: 'Ciclos de Escuta HSE-IT' },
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

  const currentOrg =
    organizations.find((o) => o.id === activeOrgId) ||
    organizations[0] ||
    (user?.companyName ? { id: 'default', name: user.companyName } : null);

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

        {/* Footer do Sidebar: Empresa Ativa + Usuário integrados */}
        <div className="shell-sidebar-footer" ref={footerRef}>
          {organizations.length > 0 && onSwitchOrg && currentOrg && (
            <>
              {orgMenuOpen && (
                <div className="shell-org-popover" role="listbox" aria-label="Selecionar empresa ativa">
                  <div className="shell-org-popover-header">Empresa ativa</div>
                  {organizations.map((org) => {
                    const isSelected = org.id === (activeOrgId || organizations[0]?.id);
                    return (
                      <button
                        key={org.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`shell-org-option ${isSelected ? 'active' : ''}`}
                        onClick={() => {
                          setOrgMenuOpen(false);
                          if (!isSelected) onSwitchOrg(org.id);
                        }}
                      >
                        <span className="truncate">
                          {org.name}
                          {org.cnpj ? ` · ${org.cnpj.slice(0, 8)}` : ''}
                        </span>
                        {isSelected && (
                          <i className="fa-solid fa-check text-[10px]" style={{ color: '#A5B4FC' }} aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                  <div className="shell-org-manage">
                    <button
                      type="button"
                      className="shell-org-option"
                      onClick={() => {
                        setOrgMenuOpen(false);
                        onNavigate('organizacao');
                      }}
                    >
                      <span>
                        <i className="fa-solid fa-plus mr-1.5 text-[10px]" aria-hidden="true" />
                        Gerenciar empresas
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="shell-org-trigger"
                aria-expanded={orgMenuOpen}
                aria-haspopup="listbox"
                onClick={() => setOrgMenuOpen((prev) => !prev)}
                title={`Empresa ativa: ${currentOrg.name}`}
              >
                <span className="shell-org-badge" aria-hidden="true">
                  <i className="fa-solid fa-building" />
                </span>
                <span className="shell-org-meta">
                  <span className="shell-org-eyebrow">Empresa ativa</span>
                  <span className="shell-org-name">{currentOrg.name}</span>
                </span>
                <i
                  className={`fa-solid ${orgMenuOpen ? 'fa-chevron-down' : 'fa-chevron-up'} shell-org-chevron`}
                  aria-hidden="true"
                />
              </button>

              <div className="shell-footer-divider" />
            </>
          )}

          <div className="shell-user-row">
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
                <span className="shell-user-company" title={user?.email || user?.companyName}>
                  {user?.email || user?.companyName || 'Conta ativa'}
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
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <main className="shell-content" id="main-content">
        <div className="shell-viewport">{children}</div>
      </main>
    </div>
  );
};
