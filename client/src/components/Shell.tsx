import React, { useEffect, useRef, useState } from 'react';
import { BrandMark } from './BrandMark';

interface OrgSummary {
  id: string;
  name: string;
  cnpj?: string;
  isPrimary?: boolean;
}

interface ShellProps {
  currentRoute: string;
  notificationCounts?: Partial<Record<'pesquisas' | 'resultados' | 'riscos', number>>;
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
  notificationCounts = {},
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

  const primaryNavItems = [
    { id: 'hoje', label: 'Hoje', icon: 'fa-house', description: 'Visão geral' },
    { id: 'organizacao', label: 'Equipe', icon: 'fa-users-gear', description: 'Colaboradores e setores' },
  ];

  const preventionNavItems = [
    { id: 'pesquisas', label: 'Pesquisas', icon: 'fa-clipboard-list', description: 'Inicie e acompanhe uma coleta', alert: 'pesquisas encerradas' },
    { id: 'resultados', label: 'Resultados', icon: 'fa-chart-pie', description: 'Veja resultados e recomendações', alert: 'resultados disponíveis' },
    { id: 'riscos', label: 'Avaliar riscos', icon: 'fa-shield-halved', description: 'Revise sinais e avaliações técnicas', alert: 'sinais aguardando revisão' },
  ];

  const trackingNavItems = [
    { id: 'acoes', label: 'Medidas', icon: 'fa-list-check', description: 'Acompanhamento contínuo entre pesquisas' },
  ];

  const accountNavItems = [
    { id: 'configuracoes', label: 'Configurações', icon: 'fa-gear', description: 'Dados da conta' },
  ];

  const isActionResponsible = user?.role === 'action_responsible';
  const responsibleNavItems = [
        { id: 'hoje', label: 'Hoje', icon: 'fa-house', description: 'Suas pendências' },
        { id: 'acoes', label: 'Minhas Medidas', icon: 'fa-list-check', description: 'Atribuições e execução' },
        { id: 'configuracoes', label: 'Minha Conta', icon: 'fa-gear', description: 'Perfil e senha' },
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
            <BrandMark size={34} />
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
          {isActionResponsible ? responsibleNavItems.map((item) => {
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
                <span className="shell-nav-icon-wrap">
                  <i className={`fa-solid ${item.icon} shell-nav-icon`} aria-hidden="true" />
                </span>
                <span className="shell-nav-copy">
                  <span className="shell-nav-label">{item.label}</span>
                  <span className="shell-nav-description">{item.description}</span>
                </span>
              </button>
            );
          }) : (
            <>
              <div className="shell-nav-group">
                {primaryNavItems.map((item) => {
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
                      <span className="shell-nav-icon-wrap"><i className={`fa-solid ${item.icon} shell-nav-icon`} aria-hidden="true" /></span>
                      <span className="shell-nav-copy">
                        <span className="shell-nav-label">{item.label}</span>
                        <span className="shell-nav-description">{item.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="shell-nav-group shell-nav-group--cycle">
                <span className="shell-nav-group-title">Ciclo de pesquisa</span>
                {preventionNavItems.map((item) => {
                  const isActive = currentRoute === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-nav={item.id}
                      className={`shell-nav-link shell-nav-link--cycle ${isActive ? 'active' : ''}`}
                      onClick={() => onNavigate(item.id)}
                      title={(notificationCounts[item.id as keyof typeof notificationCounts] || 0) > 0
                        ? `${notificationCounts[item.id as keyof typeof notificationCounts]} ${item.alert}`
                        : item.description}
                      aria-label={`${item.label}. ${item.description}${notificationCounts[item.id as keyof typeof notificationCounts] ? `. ${notificationCounts[item.id as keyof typeof notificationCounts]} ${item.alert}` : ''}`}
                      aria-current={isActive ? 'step' : undefined}
                    >
                      <span className="shell-nav-icon-wrap">
                        <i className={`fa-solid ${item.icon} shell-nav-icon`} aria-hidden="true" />
                        {(notificationCounts[item.id as keyof typeof notificationCounts] || 0) > 0 && (
                          <span className="shell-nav-step" aria-hidden="true">
                            {notificationCounts[item.id as keyof typeof notificationCounts]! > 9 ? '9+' : notificationCounts[item.id as keyof typeof notificationCounts]}
                          </span>
                        )}
                      </span>
                      <span className="shell-nav-copy">
                        <span className="shell-nav-label">{item.label}</span>
                        <span className="shell-nav-description">{item.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="shell-nav-group shell-nav-group--cycle shell-nav-group--tracking">
                <span className="shell-nav-group-title">Acompanhamento contínuo</span>
                {trackingNavItems.map((item) => {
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
                      <span className="shell-nav-icon-wrap"><i className={`fa-solid ${item.icon} shell-nav-icon`} aria-hidden="true" /></span>
                      <span className="shell-nav-copy">
                        <span className="shell-nav-label">{item.label}</span>
                        <span className="shell-nav-description">{item.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="shell-nav-group shell-nav-group--account">
                {accountNavItems.map((item) => {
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
                      <span className="shell-nav-icon-wrap"><i className={`fa-solid ${item.icon} shell-nav-icon`} aria-hidden="true" /></span>
                      <span className="shell-nav-copy">
                        <span className="shell-nav-label">{item.label}</span>
                        <span className="shell-nav-description">{item.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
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
