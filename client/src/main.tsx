import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { Shell } from './components/Shell';
import { AIPet } from './components/AIPet';
import { LoadingSpinner } from './components/LoadingSpinner';
import { TeamManagementPanel } from './components/TeamManagementPanel';
import { AuthView } from './views/AuthView';
import { TodayView } from './views/TodayView';
import { SurveysView } from './views/SurveysView';
import { SurveyCreateModal } from './views/SurveyCreateModal';
import { ResultsView } from './views/ResultsView';
import { ActionsView } from './views/ActionsView';
import { OrganizationView } from './views/OrganizationView';
import { CompaniesView } from './views/CompaniesView';
import { OnboardingView } from './views/OnboardingView';
import { RiskAssessmentView } from './views/RiskAssessmentView';
import { RespondView } from './views/RespondView';
import { LandingView } from './views/LandingView';
import MethodologyView from './views/MethodologyView';
import { get, post, del } from './core/api';
import type { Survey, Account } from '../../types';

export type Route =
  | 'hoje'
  | 'empresas'
  | 'pesquisas'
  | 'resultados'
  | 'acoes'
  | 'organizacao'
  | 'configuracoes'
  | 'onboarding'
  | 'riscos'
  | 'responder';

interface AppUser {
  id: string;
  name: string;
  email: string;
  companyName: string;
  role?: string;
  avatarUrl?: string | null;
}

/**
 * Extrai a rota e possíveis parâmetros da URL do navegador.
 */
function parseUrlRoute(): { route: Route; token?: string; targetId?: string; invitationToken?: string } {
  const pathname = window.location.pathname;

  // 1. Rota pública de resposta (/responder/:token ou /respond/:token)
  const matchRespond = pathname.match(/^\/(?:responder|respond)\/([a-zA-Z0-9_-]+)/);
  if (matchRespond) {
    return { route: 'responder', token: matchRespond[1] };
  }

  // 2. Parâmetro de query ?token=...
  const urlParams = new URLSearchParams(window.location.search);
  const invitationToken = urlParams.get('invite') || undefined;
  const queryToken = urlParams.get('token');
  if (queryToken && pathname.includes('respond')) {
    return { route: 'responder', token: queryToken };
  }

  // 3. Rotas administrativas principais
  const clean = pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
  if (clean === 'evidencias') return { route: 'riscos' };
  const validRoutes: Route[] = [
    'hoje',
    'empresas',
    'pesquisas',
    'resultados',
    'acoes',
    'organizacao',
    'configuracoes',
    'onboarding',
    'riscos',
  ];

  if (validRoutes.includes(clean as Route)) {
    const targetId = urlParams.get('id') || pathname.split('/')[1] || undefined;
    return { route: clean as Route, targetId };
  }

  return { route: 'hoje', invitationToken };
}

const App: React.FC = () => {
  const [initialUrl] = useState(() => parseUrlRoute());
  const [route, setRoute] = useState<Route>(initialUrl.route);
  const [respondToken, setRespondToken] = useState<string | undefined>(initialUrl.token);
  const [selectedReportId, setSelectedReportId] = useState<string | undefined>(initialUrl.targetId);

  const [user, setUser] = useState<AppUser | null>(null);
  const [notificationCounts, setNotificationCounts] = useState<Partial<Record<'pesquisas' | 'resultados' | 'riscos', number>>>({});
  const [unauthScreen, setUnauthScreen] = useState<'landing' | 'login' | 'register'>(() => initialUrl.invitationToken ? 'register' : 'landing');
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string; cnpj?: string }>>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>(() => localStorage.getItem('equilibra_org_id') || '');
  const [authLoading, setAuthLoading] = useState(initialUrl.route !== 'responder');
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [surveyModalOpen, setSurveyModalOpen] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [hasEnteredPanel, setHasEnteredPanel] = useState(
    () => !['empresas', 'onboarding', 'responder'].includes(initialUrl.route),
  );
  const [settingsTab, setSettingsTab] = useState<'account' | 'team'>(
    () => {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'team') return 'team';
      return 'account';
    },
  );
  const [surveyGuardToast, setSurveyGuardToast] = useState<string | null>(null);
  const [surveysLoading, setSurveysLoading] = useState(true);
  const [routeTransitioning, setRouteTransitioning] = useState(false);
  const previousLocationRef = useRef(`${initialUrl.route}:${initialUrl.targetId || ''}`);
  const routeTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const currentLocation = `${route}:${selectedReportId || ''}`;
    if (previousLocationRef.current === currentLocation) return;

    previousLocationRef.current = currentLocation;
    setRouteTransitioning(true);
    if (routeTransitionTimerRef.current) clearTimeout(routeTransitionTimerRef.current);
    routeTransitionTimerRef.current = setTimeout(() => {
      setRouteTransitioning(false);
      routeTransitionTimerRef.current = null;
    }, 240);

    return () => {
      if (routeTransitionTimerRef.current) clearTimeout(routeTransitionTimerRef.current);
    };
  }, [route, selectedReportId]);

  // ───── 1. Ouvir evento de navegação nativa do navegador (Popstate / Voltar / Avançar) ─────
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseUrlRoute();
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      setRoute(parsed.route);
      if (parsed.route === 'configuracoes' && tabParam === 'team') {
        setSettingsTab('team');
      } else if (parsed.route === 'configuracoes') {
        setSettingsTab('account');
      }
      setRespondToken(parsed.token);
      setSelectedReportId(parsed.targetId);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const viewport = document.querySelector<HTMLElement>('.shell-viewport');
    if (viewport) viewport.scrollTo({ top: 0, behavior: 'smooth' });
  }, [route, selectedReportId]);

  // ───── 2. Navegador SPA com atualização real de URL ─────
  const navigateTo = useCallback((newRoute: string, targetId?: string) => {
    const r = newRoute.split('/')[0] as Route;
    if (r === 'configuracoes') setSettingsTab('account');
    setRoute(r);
    setSelectedReportId(targetId);

    const query = targetId ? `?id=${encodeURIComponent(targetId)}` : '';
    const path = `/${newRoute}${query}`;
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState(null, '', path);
    }
  }, []);

  // Guard: verifica se há colaboradores/setores antes de abrir modal de pesquisa
  const handleOpenNewSurvey = useCallback(async () => {
    try {
      const [members, groups] = await Promise.all([
        get<any[]>('/members'),
        get<any[]>('/groups'),
      ]);
      const hasMembers = Array.isArray(members) && members.length > 0;
      const hasGroups = Array.isArray(groups) && groups.some((g: any) => !g.isDefault);
      if (!hasMembers || !hasGroups) {
        setSurveyGuardToast(
          !hasMembers
            ? 'Cadastre ao menos um colaborador antes de criar uma pesquisa.'
            : 'Crie ao menos um setor ou GHE antes de criar uma pesquisa.',
        );
        setTimeout(() => setSurveyGuardToast(null), 5000);
        navigateTo('organizacao');
        return;
      }
    } catch {
      // Se falhar a verificação, deixa abrir o modal normalmente
    }
    setSurveyModalOpen(true);
  }, [navigateTo]);

  // ───── 3. Carregar surveys e organizações ─────
  const loadSurveys = useCallback(async () => {
    setSurveysLoading(true);
    try {
      const data = await get<Survey[]>('/surveys');
      if (Array.isArray(data)) setSurveys(data);
    } catch {
      // Silencioso
    } finally {
      setSurveysLoading(false);
    }
  }, []);

  const loadOrganizations = useCallback(async () => {
    try {
      const orgs = await get<Array<{ id: string; name: string; cnpj?: string }>>('/organizations');
      if (Array.isArray(orgs) && orgs.length > 0) {
        setOrganizations(orgs);
        const stored = localStorage.getItem('equilibra_org_id');
        if (!stored || !orgs.some((o) => o.id === stored)) {
          localStorage.setItem('equilibra_org_id', orgs[0].id);
          setActiveOrgId(orgs[0].id);
        }
      }
    } catch {
      // Silencioso
    }
  }, []);

  const handleSwitchOrg = useCallback((orgId: string) => {
    localStorage.setItem('equilibra_org_id', orgId);
    setActiveOrgId(orgId);
    loadSurveys();
  }, [loadSurveys]);

  useEffect(() => {
    const category = ['pesquisas', 'resultados', 'riscos'].includes(route) ? route : null;
    if (!category || !user || !hasEnteredPanel) return;
    let cancelled = false;
    const markViewed = category === 'resultados'
      ? post('/management/inbox/read', { category })
      : category === 'pesquisas'
        ? post('/management/inbox/read', { category })
        : Promise.resolve();
    markViewed
      .then(() => get<{ counts?: typeof notificationCounts }>('/management/inbox'))
      .then((data) => { if (!cancelled) setNotificationCounts(data?.counts || {}); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [route, activeOrgId, surveys, user?.id, hasEnteredPanel]);

  useEffect(() => {
    if (!user || !hasEnteredPanel || ['pesquisas', 'resultados', 'riscos'].includes(route)) return;
    let cancelled = false;
    get<{ counts?: typeof notificationCounts }>('/management/inbox')
      .then((data) => { if (!cancelled) setNotificationCounts(data?.counts || {}); })
      .catch(() => { if (!cancelled) setNotificationCounts({}); });
    return () => { cancelled = true; };
  }, [activeOrgId, surveys, user?.id, hasEnteredPanel, route]);

  useEffect(() => {
    if (!user || !hasEnteredPanel) return;
    let cancelled = false;
    const refresh = () => {
      get<{ counts?: typeof notificationCounts }>('/management/inbox')
        .then((data) => { if (!cancelled) setNotificationCounts(data?.counts || {}); })
        .catch(() => {});
    };
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [activeOrgId, user?.id, hasEnteredPanel]);

  const handleSelectCompany = useCallback((orgId: string) => {
    localStorage.setItem('equilibra_org_id', orgId);
    setActiveOrgId(orgId);
    setHasEnteredPanel(true);
    loadSurveys();
    navigateTo('hoje');
  }, [loadSurveys, navigateTo]);

  // ───── 4. Verificar sessão existente ao montar (se não for rota pública de resposta) ─────
  useEffect(() => {
    if (initialUrl.route === 'responder') {
      setAuthLoading(false);
      return;
    }

    async function checkSession() {
      try {
        const account = await get<Account & { company?: string; companyName?: string; avatarUrl?: string | null }>('/auth/me');
        if (account && account.id) {
          setUser({
            id: account.id,
            name: account.name,
            email: account.email,
            companyName: account.companyName || (account as any).company || 'Equilibra',
            role: account.role,
            avatarUrl: account.avatarUrl || null,
          });
          if (account.role === 'action_responsible') {
            setSurveysLoading(false);
            setHasEnteredPanel(true);
            if (!['hoje', 'acoes', 'configuracoes'].includes(route)) {
              navigateTo('acoes');
            }
          } else {
            await Promise.all([loadSurveys(), loadOrganizations()]);
            const isInvitedMember = Boolean(account.role && account.role !== 'owner');
            try {
              const hasOnboarding = isInvitedMember || (account as any).onboardingContext || sessionStorage.getItem('equilibra_onboarding_skipped') === 'true';
              if (!hasOnboarding) {
                setNeedsOnboarding(true);
              } else if (window.location.pathname === '/' || window.location.pathname === '') {
                navigateTo(isInvitedMember ? 'hoje' : 'empresas');
              }
            } catch {
              // Ignora
            }
          }
        }
      } catch {
        // Sem sessão ativa
      } finally {
        setAuthLoading(false);
      }
    }

    checkSession();
  }, [initialUrl.route, loadSurveys, loadOrganizations]);

  // ───── 5. Handler de Login ─────
  const handleLogin = useCallback(
    async (account: Account & { token?: string; company?: string; companyName?: string; avatarUrl?: string | null }) => {
      setUser({
        id: account.id,
        name: account.name,
        email: account.email,
        companyName: (account as any).company || (account as any).companyName || 'Equilibra',
        role: account.role,
        avatarUrl: account.avatarUrl || null,
      });

      if (account.role === 'action_responsible') {
        setSurveysLoading(false);
        setHasEnteredPanel(true);
        navigateTo('acoes');
        return;
      }

      await loadOrganizations();
      await loadSurveys();

      const isInvitedMember = Boolean(account.role && account.role !== 'owner');
      if (!isInvitedMember) {
        try {
          const hasOnboarding = (account as any).onboardingContext || sessionStorage.getItem('equilibra_onboarding_skipped') === 'true';
          if (!hasOnboarding) {
            setNeedsOnboarding(true);
            navigateTo('onboarding');
            return;
          }
        } catch {
          // Ignora
        }
      }

      setHasEnteredPanel(true);
      navigateTo(isInvitedMember ? 'hoje' : 'empresas');
    },
    [navigateTo, loadOrganizations, loadSurveys],
  );

  // ───── 6. Handler de Logout ─────
  const handleLogout = useCallback(async () => {
    try {
      await post('/auth/logout', {});
    } catch {
      // Ignora falha de rede
    }
    setUser(null);
    setNotificationCounts({});
    setSurveys([]);
    setNeedsOnboarding(false);
    navigateTo('hoje');
  }, [navigateTo]);

  // ───── 7. Handler de Exclusão Real de Pesquisa no Servidor ─────
  const handleDeleteSurvey = useCallback(
    async (id: string) => {
      try {
        await del(`/surveys/${id}`);
        setSurveys((prev) => prev.filter((s) => s.id !== id));
      } catch (err: any) {
        alert(err?.data?.error || err?.message || 'Não foi possível excluir a pesquisa.');
      }
    },
    [],
  );

  // ───── 8. Handler de Nova Pesquisa criada ─────
  const handleSurveyCreated = useCallback((surveyId: string) => {
    setSurveyModalOpen(false);
    loadSurveys();
    navigateTo('pesquisas', surveyId);
  }, [loadSurveys, navigateTo]);

  // ───── Renderização da Rota Pública de Resposta ─────
  if (route === 'responder' && respondToken) {
    return <RespondView token={respondToken} />;
  }

  // ───── Loading inicial ─────
  if (authLoading) {
    return (
      <div className="app-loading" role="status" aria-live="polite">
        <LoadingSpinner size="md" />
        <strong>Preparando seu espaço</strong>
        <p>Carregando a Equilibra com segurança</p>
      </div>
    );
  }

  // ───── Tela Pública (Landing Page ou Autenticação) ─────
  if (!user) {
    if (unauthScreen === 'landing') {
      return <LandingView onGoToAuth={(m) => setUnauthScreen(m)} />;
    }
    return (
      <AuthView
        initialMode={unauthScreen}
        onBack={() => setUnauthScreen('landing')}
        onLogin={handleLogin}
      />
    );
  }

  // ───── Onboarding Contextual Obrigatório ─────
  if (needsOnboarding || route === 'onboarding') {
    return (
      <>
        <OnboardingView
          initialCompanyName={user?.companyName || ''}
          onComplete={async () => {
            setNeedsOnboarding(false);
            await loadOrganizations();
            navigateTo('empresas');
          }}
          onSkip={async () => {
            sessionStorage.setItem('equilibra_onboarding_skipped', 'true');
            setNeedsOnboarding(false);
            await loadOrganizations();
            navigateTo('empresas');
          }}
        />
        <RouteTransitionOverlay active={routeTransitioning} />
      </>
    );
  }

  // ───── Menu de Empresas (fora do painel principal) ─────
  if (route === 'empresas') {
    return (
      <>
        <CompaniesView
          activeOrgId={activeOrgId}
          user={user}
          canReturnToPanel={hasEnteredPanel && Boolean(activeOrgId)}
          onSelectCompany={handleSelectCompany}
          onReturnToPanel={() => navigateTo('hoje')}
          onOrganizationsChanged={loadOrganizations}
          onLogout={handleLogout}
        />
        <RouteTransitionOverlay active={routeTransitioning} />
      </>
    );
  }

  // ───── Visualizações Administrativas no Shell ─────
  const roleLabel =
    user.role === 'owner' || !user.role
      ? 'Administrador'
      : user.role === 'editor'
        ? 'RH / SST'
        : user.role === 'action_responsible'
          ? 'Responsável por medida'
          : 'Consulta';

  const renderView = () => {
    if (user.role === 'action_responsible' && !['hoje', 'acoes', 'configuracoes'].includes(route)) {
      return <ActionsView onOpenRisk={() => navigateTo('acoes')} role={user.role} />;
    }

    switch (route) {
      case 'hoje':
        return (
          <TodayView
            user={user}
            onNavigate={(r) => navigateTo(r)}
            onOpenRisk={(id) => navigateTo('riscos', id)}
            onOpenNewSurvey={handleOpenNewSurvey}
            onOpenNewAction={() => navigateTo(user.role === 'action_responsible' ? 'acoes' : 'riscos')}
          />
        );

      case 'pesquisas':
        return (
          <SurveysView
            surveys={surveys}
            isLoading={surveysLoading}
            selectedSurveyId={selectedReportId}
            role={user.role}
            onBackToList={() => navigateTo('pesquisas')}
            onSurveysChanged={loadSurveys}
            onCreateNew={handleOpenNewSurvey}
            onOpenSurvey={(id) => navigateTo('pesquisas', id)}
            onDeleteSurvey={handleDeleteSurvey}
            onViewResults={(id) => navigateTo('resultados', id)}
          />
        );

      case 'resultados':
        return (
          <ResultsView
            selectedReportId={selectedReportId}
            role={user.role}
            onNavigateToSurveys={() => navigateTo('pesquisas')}
            onOpenRisk={(id, reportId, factorKey) => navigateTo('riscos', reportId && factorKey ? `novo:${reportId}:${factorKey}` : id)}
          />
        );

      case 'acoes':
        return <ActionsView onOpenRisk={(id) => navigateTo('riscos', id)} role={user.role} />;

      case 'organizacao':
        return <OrganizationView role={user.role} />;

      case 'configuracoes':
        const isOwner = !user.role || user.role === 'owner';
        const activeSettingsTab = settingsTab === 'team' && isOwner ? 'team' : 'account';
        return (
          <div className="page-container space-y-6">
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="page-header">
                <div>
                  <h1 className="page-title">Configurações do Workspace</h1>
                  <p className="page-subtitle">
                    {isOwner
                      ? 'Dados da empresa, equipe e lembretes.'
                      : 'Dados da sua conta e preferências.'}
                  </p>
                </div>
              </div>

              <div className="filter-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSettingsTab === 'account'}
                  className={`filter-tab ${activeSettingsTab === 'account' ? 'active' : ''}`}
                  onClick={() => {
                    setSettingsTab('account');
                    window.history.pushState(null, '', '/configuracoes');
                  }}
                >
                  <i className="fa-solid fa-sliders mr-1.5" aria-hidden="true" /> Conta &amp; Workspace
                </button>
                {isOwner && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeSettingsTab === 'team'}
                    className={`filter-tab ${activeSettingsTab === 'team' ? 'active' : ''}`}
                    onClick={() => {
                      setSettingsTab('team');
                      window.history.pushState(null, '', '/configuracoes?tab=team');
                    }}
                  >
                    <i className="fa-solid fa-users mr-1.5" aria-hidden="true" /> Equipe &amp; Lembretes
                  </button>
                )}
              </div>

              {activeSettingsTab === 'team' && isOwner ? (
                <TeamManagementPanel />
              ) : (
              <div className="w-full">
              {/* Perfil da Empresa e Conta */}
              <div className="card p-5 bg-surface border border-border space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-surface-subtle color-text-secondary flex items-center justify-center font-bold border border-border">
                      <i className="fa-solid fa-building" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm color-text-primary m-0">Perfil Organizacional</h3>
                      <span className="text-[11px] color-text-muted">Dados cadastrais e enquadramento</span>
                    </div>
                  </div>
                  <span className="badge badge-success text-[10px]">Ativo</span>
                </div>

                {/* Foto de Perfil */}
                <div className="flex items-center gap-3 pb-3 border-b border-border">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-primary text-white flex items-center justify-center font-bold text-sm flex-shrink-0 border border-border shadow-sm">
                    {user.avatarUrl ? (
                      <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
                    ) : (
                      (user.name || 'G').slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <label className="btn btn-secondary btn-xs cursor-pointer">
                        <i className="fa-solid fa-camera mr-1" aria-hidden="true" /> Escolher Foto
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (file.size > 2 * 1024 * 1024) {
                              alert('A imagem deve ter no máximo 2MB.');
                              return;
                            }
                            const reader = new FileReader();
                            reader.onload = async () => {
                              const avatarUrl = reader.result as string;
                              try {
                                await post('/auth/avatar', { avatarUrl });
                                setUser((prev) => prev ? { ...prev, avatarUrl } : null);
                              } catch (err: any) {
                                alert(err?.message || 'Erro ao salvar foto.');
                              }
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                      {user.avatarUrl && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs color-danger"
                          onClick={async () => {
                            try {
                              await post('/auth/avatar', { avatarUrl: null });
                              setUser((prev) => prev ? { ...prev, avatarUrl: null } : null);
                            } catch (err: any) {
                              alert(err?.message || 'Erro ao remover foto.');
                            }
                          }}
                        >
                          <i className="fa-solid fa-trash-can mr-1" aria-hidden="true" /> Remover
                        </button>
                      )}
                    </div>
                    <span className="text-[10px] color-text-muted block">Foto exibida na barra lateral e perfil.</span>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-border-subtle">
                    <span className="color-text-muted">Razão Social:</span>
                    <strong className="color-text-primary">{user.companyName}</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border-subtle">
                    <span className="color-text-muted">Gestor Responsável:</span>
                    <span className="color-text-secondary">{user.name}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border-subtle">
                    <span className="color-text-muted">E-mail Corporativo:</span>
                    <span className="color-text-secondary">{user.email}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="color-text-muted">Perfil de Permissão:</span>
                    <span className="badge badge-neutral text-[10px]">{roleLabel}</span>
                  </div>
                </div>

                {(!user.role || user.role === 'owner' || user.role === 'editor') && (
                  <div className="pt-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm w-full"
                      onClick={() => navigateTo('onboarding')}
                    >
                      <i className="fa-solid fa-sliders mr-1" aria-hidden="true" /> Atualizar Contexto & CNAE
                    </button>
                  </div>
                )}
              </div>

              </div>
              )}
            </div>
          </div>
        );

      case 'riscos':
        return (
          <RiskAssessmentView
            selectedRiskId={selectedReportId}
            onSignalsViewed={() => {
              get<{ counts?: typeof notificationCounts }>('/management/inbox')
                .then((data) => setNotificationCounts(data?.counts || {}))
                .catch(() => {});
            }}
            onNavigateToActions={() => navigateTo('acoes')}
            onNavigateToResults={(reportId) => navigateTo('resultados', reportId)}
            onClearSelection={() => navigateTo('riscos')}
            role={user.role}
          />
        );

      default:
        return (
          <TodayView
            user={user}
            onNavigate={(r) => navigateTo(r)}
            onOpenRisk={(id) => navigateTo('riscos', id)}
            onOpenNewSurvey={handleOpenNewSurvey}
            onOpenNewAction={() => navigateTo(user.role === 'action_responsible' ? 'acoes' : 'riscos')}
          />
        );
    }
  };

  return (
    <>
      {surveyGuardToast && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 9999,
            maxWidth: 380,
            padding: '12px 16px',
            borderRadius: 10,
            background: 'var(--color-warning-bg)',
            border: '1px solid var(--color-warning-border)',
            color: 'var(--color-warning-text)',
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span style={{ flex: 1 }}>{surveyGuardToast}</span>
          <button
            type="button"
            onClick={() => setSurveyGuardToast(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 2 }}
            aria-label="Fechar aviso"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
      )}

      <Shell
        currentRoute={route}
        notificationCounts={notificationCounts}
        user={user}
        organizations={organizations}
        activeOrgId={activeOrgId}
        onSwitchOrg={handleSwitchOrg}
        onNavigate={(r) => navigateTo(r)}
        onLogout={handleLogout}
      >
        <div className="shell-route-transition" key={`${activeOrgId || 'root'}:${route}:${selectedReportId || ''}`}>
          {renderView()}
        </div>
        <RouteTransitionOverlay active={routeTransitioning} />
      </Shell>

      <SurveyCreateModal
        isOpen={surveyModalOpen}
        onClose={() => setSurveyModalOpen(false)}
        onSuccess={handleSurveyCreated}
      />

      {/* Equi — Assistente flutuante (apenas dentro do painel, fora de responder) */}
      <AIPet
        currentRoute={route}
        userId={user.id}
        companyName={user?.companyName}
        onNavigate={(r) => navigateTo(r)}
      />
    </>
  );
};

const RouteTransitionOverlay: React.FC<{ active: boolean }> = ({ active }) =>
  active ? (
    <div className="route-transition-overlay" role="status" aria-live="polite" aria-label="Carregando página">
      <LoadingSpinner size="md" />
      <span className="sr-only">Carregando página</span>
    </div>
  ) : null;

const container = document.getElementById('root');
if (container) {
  const isMethodologyPage = window.location.pathname.replace(/\/+$/, '') === '/metodologia';
  createRoot(container).render(isMethodologyPage ? <MethodologyView /> : <App />);
}
