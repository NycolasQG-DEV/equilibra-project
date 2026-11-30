import React, { useEffect, useRef, useState } from 'react';

interface OrgSummary {
  id: string;
  name: string;
  cnpj?: string;
  isPrimary?: boolean;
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
  const sidebarRef = useRef<HTMLElement>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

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
    { id: 'hoje', label: 'Hoje', icon: 'fa-house', description: 'Visão geral' },
    { id: 'organizacao', label: 'Equipe', icon: 'fa-users-gear', description: 'Colaboradores e setores' },
    { id: 'pesquisas', label: 'Pesquisas', icon: 'fa-clipboard-list', description: 'Coletas HSE-IT' },
    { id: 'resultados', label: 'Resultados', icon: 'fa-chart-pie', description: 'Relatórios por setor' },
    { id: 'riscos', label: 'Riscos NR-1', icon: 'fa-shield-halved', description: 'Matriz 5×5 e PGR' },
    { id: 'acoes', label: 'Plano de Ação', icon: 'fa-list-check', description: 'Ações 5W2H' },
    { id: 'configuracoes', label: 'Configurações', icon: 'fa-gear', description: 'Conta e assinatura' },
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

  const canSwitch = organizations.length > 0 && Boolean(onSwitchOrg);

  return (
    <div className={`shell-layout ${sidebarExpanded ? 'sidebar-expanded' : 'sidebar-collapsed'}`}>
      {/* Sidebar Lateral */}
      <aside
        ref={sidebarRef}
        className="shell-sidebar"
        aria-label="Menu principal"
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => {
          const activeElement = document.activeElement;
          setSidebarExpanded(Boolean(
            sidebarRef.current?.contains(activeElement) && activeElement?.matches(':focus-visible'),
          ));
        }}
        onFocusCapture={(event) => {
          if ((event.target as HTMLElement).matches(':focus-visible')) setSidebarExpanded(true);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setSidebarExpanded(
              event.currentTarget.matches(':hover') || Boolean(event.currentTarget.querySelector(':focus-visible')),
            );
          }
        }}
      >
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

        {/* Empresa ativa + retorno ao menu de empresas */}
        <div className="shell-company-wrap">
          <button
            type="button"
            data-tour="company-switch"
            className="shell-company-bar"
            onClick={() => onNavigate('empresas')}
            title={`Trocar empresa (atual: ${currentOrg?.name || 'Empresa'})`}
            aria-label={`Empresa ativa: ${currentOrg?.name || 'Empresa'}. Clique para trocar de empresa`}
          >
            <span className="shell-company-monogram" aria-hidden="true">
              {(currentOrg?.name || 'E')
                .trim()
                .split(/\s+/)
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </span>
            <span className="shell-company-meta">
              <span className="shell-company-kicker">Empresa ativa</span>
              <span className="shell-company-name">{currentOrg?.name || 'Empresa'}</span>
            </span>
            <i className="fa-solid fa-arrow-right-arrow-left shell-company-switch-icon" aria-hidden="true" />
          </button>
        </div>

        {/* Nav */}
        <nav className="shell-nav" aria-label="Navegação principal">
          {navItems.map((item) => {
            const isActive = currentRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-nav={item.id}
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

        {/* Footer do Sidebar: Usuário + Empresa Ativa em um único bloco integrado */}
        <div className="shell-sidebar-footer" ref={footerRef}>
          {orgMenuOpen && canSwitch && (
            <div className="shell-org-popover" role="listbox" aria-label="Alternar empresa ativa">
              <div className="shell-org-popover-header">Alternar empresa</div>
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
                      if (!isSelected && onSwitchOrg) onSwitchOrg(org.id);
                    }}
                  >
                    <span className="truncate">
                      {org.name}
                      {org.isPrimary ? ' (Principal)' : ''}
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
                    onNavigate('empresas');
                  }}
                >
                  <span>
                    <i className="fa-solid fa-building mr-1.5 text-[10px]" aria-hidden="true" />
                    Gerenciar empresas
                  </span>
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            className="shell-user-switcher"
            onClick={() => canSwitch && setOrgMenuOpen((prev) => !prev)}
            aria-expanded={canSwitch ? orgMenuOpen : undefined}
            aria-haspopup={canSwitch ? 'listbox' : undefined}
            title={currentOrg ? `${user?.name || 'Gestor'} · ${currentOrg.name}` : user?.name}
          >
            <div className="shell-user-avatar" aria-hidden="true">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.name || 'Foto de perfil'} />
              ) : (
                initials
              )}
            </div>
            <div className="shell-user-details">
              <span className="shell-user-name">{user?.name || 'Gestor'}</span>
              <span className="shell-user-org-line">
                <span>{currentOrg?.name || user?.companyName || 'Empresa'}</span>
                {canSwitch && (
                  <i
                    className={`fa-solid ${orgMenuOpen ? 'fa-chevron-down' : 'fa-chevron-up'} text-[9px] opacity-75 flex-shrink-0`}
                    aria-hidden="true"
                  />
                )}
              </span>
            </div>
          </button>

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
