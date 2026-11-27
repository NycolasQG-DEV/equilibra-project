import React, { useEffect, useState, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { Shell } from './components/Shell';
import { AuthView } from './views/AuthView';
import { TodayView } from './views/TodayView';
import { SurveysView } from './views/SurveysView';
import { SurveyCreateModal } from './views/SurveyCreateModal';
import { ResultsView } from './views/ResultsView';
import { ActionsView } from './views/ActionsView';
import { OrganizationView } from './views/OrganizationView';
import { CompaniesView } from './views/CompaniesView';
import { OnboardingView } from './views/OnboardingView';
import { EvidenceCollectionView } from './views/EvidenceCollectionView';
import { RiskAssessmentView } from './views/RiskAssessmentView';
import { RespondView } from './views/RespondView';
import { LandingView } from './views/LandingView';
import { BillingView } from './views/BillingView';
import { get, post, del } from './core/api';
import type { Survey, Account } from '../../types';

export type Route =
  | 'hoje'
  | 'empresas'
  | 'pesquisas'
  | 'resultados'
  | 'acoes'
  | 'organizacao'
  | 'planos'
  | 'configuracoes'
  | 'onboarding'
  | 'evidencias'
  | 'riscos'
  | 'responder';

interface AppUser {
  name: string;
  email: string;
  companyName: string;
  role?: string;
  avatarUrl?: string | null;
}

/**
 * Extrai a rota e possíveis parâmetros da URL do navegador.
 */
function parseUrlRoute(): { route: Route; token?: string; targetId?: string } {
  const pathname = window.location.pathname;

  // 1. Rota pública de resposta (/responder/:token ou /respond/:token)
  const matchRespond = pathname.match(/^\/(?:responder|respond)\/([a-zA-Z0-9_-]+)/);
  if (matchRespond) {
    return { route: 'responder', token: matchRespond[1] };
  }

  // 2. Parâmetro de query ?token=...
  const urlParams = new URLSearchParams(window.location.search);
  const queryToken = urlParams.get('token');
  if (queryToken && pathname.includes('respond')) {
    return { route: 'responder', token: queryToken };
  }

  // 3. Rotas administrativas principais
  const clean = pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
  const validRoutes: Route[] = [
    'hoje',
    'empresas',
    'pesquisas',
    'resultados',
    'acoes',
    'organizacao',
    'planos',
    'configuracoes',
    'onboarding',
    'evidencias',
    'riscos',
  ];

  if (validRoutes.includes(clean as Route)) {
    const targetId = urlParams.get('id') || pathname.split('/')[1] || undefined;
    return { route: clean as Route, targetId };
  }

  return { route: 'hoje' };
}

const App: React.FC = () => {
  const [initialUrl] = useState(() => parseUrlRoute());
  const [route, setRoute] = useState<Route>(initialUrl.route);
  const [respondToken, setRespondToken] = useState<string | undefined>(initialUrl.token);
  const [selectedReportId, setSelectedReportId] = useState<string | undefined>(initialUrl.targetId);

  const [user, setUser] = useState<AppUser | null>(null);
  const [unauthScreen, setUnauthScreen] = useState<'landing' | 'login' | 'register'>('landing');
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string; cnpj?: string }>>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>(() => localStorage.getItem('equilibra_org_id') || '');
  const [authLoading, setAuthLoading] = useState(initialUrl.route !== 'responder');
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [surveyModalOpen, setSurveyModalOpen] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'account' | 'billing'>('account');
  const [surveyGuardToast, setSurveyGuardToast] = useState<string | null>(null);

  // ───── 1. Ouvir evento de navegação nativa do navegador (Popstate / Voltar / Avançar) ─────
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseUrlRoute();
      setRoute(parsed.route);
      if (parsed.route === 'planos') {
        setSettingsTab('billing');
      } else if (parsed.route === 'configuracoes') {
        setSettingsTab('account');
      }
      setRespondToken(parsed.token);
      setSelectedReportId(parsed.targetId);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // ───── 2. Navegador SPA com atualização real de URL ─────
  const navigateTo = useCallback((newRoute: string, targetId?: string) => {
    const r = newRoute.split('/')[0] as Route;
    if (r === 'planos') {
      setRoute('configuracoes');
      setSettingsTab('billing');
    } else {
      if (r === 'configuracoes') setSettingsTab('account');
      setRoute(r);
    }
    setSelectedReportId(targetId);

    const effectiveRoute = r === 'planos' ? 'configuracoes' : newRoute;
    const path = targetId ? `/${effectiveRoute}?id=${targetId}` : `/${effectiveRoute}`;
    if (window.location.pathname !== path) {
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
    try {
      const data = await get<Survey[]>('/surveys');
      if (Array.isArray(data)) setSurveys(data);
    } catch {
      // Silencioso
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

  const handleSelectCompany = useCallback((orgId: string) => {
    localStorage.setItem('equilibra_org_id', orgId);
    setActiveOrgId(orgId);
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
            name: account.name,
            email: account.email,
            companyName: account.companyName || (account as any).company || 'Equilibra',
            role: account.role,
            avatarUrl: account.avatarUrl || null,
          });
          await Promise.all([loadSurveys(), loadOrganizations()]);

          try {
            const hasOnboarding = (account as any).onboardingContext || sessionStorage.getItem('equilibra_onboarding_skipped') === 'true';
            if (!hasOnboarding) {
              setNeedsOnboarding(true);
            } else if (window.location.pathname === '/' || window.location.pathname === '') {
              navigateTo('empresas');
            }
          } catch {
            // Ignora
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
        name: account.name,
        email: account.email,
        companyName: (account as any).company || (account as any).companyName || 'Equilibra',
        role: account.role,
        avatarUrl: account.avatarUrl || null,
      });

      await loadOrganizations();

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

      navigateTo('empresas');
    },
    [navigateTo, loadOrganizations],
  );

  // ───── 6. Handler de Logout ─────
  const handleLogout = useCallback(async () => {
    try {
      await post('/auth/logout', {});
    } catch {
      // Ignora falha de rede
    }
    setUser(null);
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
  const handleSurveyCreated = useCallback(() => {
    setSurveyModalOpen(false);
    loadSurveys();
    navigateTo('pesquisas');
  }, [loadSurveys, navigateTo]);

  // ───── Renderização da Rota Pública de Resposta ─────
  if (route === 'responder' && respondToken) {
    return <RespondView token={respondToken} />;
  }

  // ───── Loading inicial ─────
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-subtle">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
            <i className="fa-solid fa-scale-balanced text-primary text-xl animate-pulse" aria-hidden="true" />
          </div>
          <p className="text-xs color-text-muted font-medium">Carregando Equilibra…</p>
        </div>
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
      <OnboardingView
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
    );
  }

  // ───── Menu de Empresas (fora do painel principal) ─────
  if (route === 'empresas') {
    return (
      <CompaniesView
        activeOrgId={activeOrgId}
        user={user}
        onSelectCompany={handleSelectCompany}
        onOrganizationsChanged={loadOrganizations}
        onLogout={handleLogout}
      />
    );
  }

  // ───── Visualizações Administrativas no Shell ─────
  const renderView = () => {
    switch (route) {
      case 'hoje':
        return (
          <TodayView
            user={user}
            onNavigate={(r) => navigateTo(r)}
            onOpenNewSurvey={handleOpenNewSurvey}
            onOpenNewAction={() => navigateTo('acoes')}
          />
        );

      case 'pesquisas':
        return (
          <SurveysView
            surveys={surveys}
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
            onNavigateToActions={() => navigateTo('acoes')}
            onNavigateToSurveys={() => navigateTo('pesquisas')}
          />
        );

      case 'acoes':
        return <ActionsView />;

      case 'organizacao':
        return <OrganizationView />;

      case 'planos':
      case 'configuracoes':
        const activeSettingsTab = route === 'planos' ? 'billing' : settingsTab;
        return (
          <div className="page-container space-y-6">
            <div className="page-header">
              <div>
                <h1 className="page-title">Configurações do Workspace</h1>
                <p className="page-subtitle">
                  Dados da empresa, assinatura, integrações e preferências da conta.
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
                  if (route === 'planos') setRoute('configuracoes');
                }}
              >
                <i className="fa-solid fa-sliders mr-1.5" aria-hidden="true" /> Conta &amp; Workspace
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSettingsTab === 'billing'}
                className={`filter-tab ${activeSettingsTab === 'billing' ? 'active' : ''}`}
                onClick={() => setSettingsTab('billing')}
              >
                <i className="fa-solid fa-credit-card mr-1.5" aria-hidden="true" /> Planos &amp; Assinatura
              </button>
            </div>

            {activeSettingsTab === 'billing' ? (
              <BillingView />
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card 1: Perfil da Empresa */}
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
                    <span className="badge badge-neutral text-[10px]">{user.role || 'Administrador / SST'}</span>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm w-full"
                    onClick={() => navigateTo('onboarding')}
                  >
                    <i className="fa-solid fa-sliders mr-1" aria-hidden="true" /> Atualizar Contexto & CNAE
                  </button>
                </div>
              </div>

              {/* Card 2: Privacidade & LGPD */}
              <div className="card p-5 bg-surface border border-border space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-success-subtle text-success flex items-center justify-center font-bold border border-success-border">
                      <i className="fa-solid fa-shield-halved" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm color-text-primary m-0">Privacidade & LGPD (NR-1)</h3>
                      <span className="text-[11px] color-text-muted">Anonimização e salvaguardas</span>
                    </div>
                  </div>
                  <span className="badge badge-success text-[10px]">Conforme</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-border-subtle">
                    <span className="color-text-muted">Quórum de Anonimato:</span>
                    <strong className="color-text-primary">Mínimo de 5 respostas</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border-subtle">
                    <span className="color-text-muted">Criptografia em Repouso:</span>
                    <span>HMAC-SHA256 Fail-Closed</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border-subtle">
                    <span className="color-text-muted">Isolamento Multi-tenant:</span>
                    <span>Segregação estrita por Workspace</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="color-text-muted">Auditoria de Expurgo:</span>
                    <span>Logs imutáveis de expurgo seguro</span>
                  </div>
                </div>

                <div className="notice-box notice-box--info text-[11px]">
                  <i className="fa-solid fa-lock notice-icon" aria-hidden="true" />
                  <span>Respostas individuais são irrevogavelmente anonimizadas e agrupadas por setor.</span>
                </div>
              </div>

              {/* Card 3: Canais de Escuta */}
              <div className="card p-5 bg-surface border border-border space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-surface-subtle color-text-secondary flex items-center justify-center font-bold border border-border">
                      <i className="fa-solid fa-share-nodes" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm color-text-primary m-0">Canais de Coleta &amp; Disparo</h3>
                      <span className="text-[11px] color-text-muted">E-mail Transacional e Web Links</span>
                    </div>
                  </div>
                  <span className="badge badge-success text-[10px]">Ativo</span>
                </div>

                <div className="space-y-2 text-xs color-text-secondary">
                  <div className="p-2 bg-surface-subtle rounded-md flex items-center justify-between border border-border">
                    <span className="flex items-center gap-2">
                      <i className="fa-solid fa-envelope text-primary text-base" aria-hidden="true" />
                      <strong className="color-text-primary">E-mail Transacional (Resend / SMTP)</strong>
                    </span>
                    <span className="badge badge-success text-[10px]">Configurável</span>
                  </div>
                  <div className="p-2 bg-surface-subtle rounded-md flex items-center justify-between border border-border">
                    <span className="flex items-center gap-2">
                      <i className="fa-solid fa-globe color-text-secondary text-base" aria-hidden="true" />
                      <strong className="color-text-primary">Link Web Individual e Resposta Anônima</strong>
                    </span>
                    <span className="badge badge-success text-[10px]">Ativo</span>
                  </div>
                </div>
              </div>

              {/* Card 4: Backup & Snapshot */}
              <div className="card p-5 bg-surface border border-border space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-surface-subtle color-text-secondary flex items-center justify-center font-bold border border-border">
                      <i className="fa-solid fa-floppy-disk" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm color-text-primary m-0">Persistência & Backup</h3>
                      <span className="text-[11px] color-text-muted">Sincronização Cloud & Local</span>
                    </div>
                  </div>
                  <span className="badge badge-neutral text-[10px]">Sincronizado</span>
                </div>

                <p className="text-xs color-text-secondary leading-relaxed m-0">
                  O workspace possui persistência atômica transacional no servidor com suporte a espelhamento contínuo
                  em PostgreSQL gerenciado via Supabase.
                </p>

                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm flex-1"
                    onClick={() => navigateTo('hoje')}
                  >
                    <i className="fa-solid fa-gauge-high mr-1" aria-hidden="true" /> Ir para o Painel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm flex-1"
                    onClick={() => navigateTo('pesquisas')}
                  >
                    <i className="fa-solid fa-clipboard-list mr-1" aria-hidden="true" /> Ver Pesquisas
                  </button>
                </div>
              </div>
            </div>
            )}
          </div>
        );

      case 'evidencias':
        return <EvidenceCollectionView />;

      case 'riscos':
        return <RiskAssessmentView />;

      default:
        return (
          <TodayView
            user={user}
            onNavigate={(r) => navigateTo(r)}
            onOpenNewSurvey={handleOpenNewSurvey}
            onOpenNewAction={() => navigateTo('acoes')}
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
        currentRoute={route === 'planos' ? 'configuracoes' : route}
        user={user}
        organizations={organizations}
        activeOrgId={activeOrgId}
        onSwitchOrg={handleSwitchOrg}
        onNavigate={(r) => navigateTo(r)}
        onLogout={handleLogout}
      >
        <React.Fragment key={activeOrgId || 'root'}>{renderView()}</React.Fragment>
      </Shell>

      <SurveyCreateModal
        isOpen={surveyModalOpen}
        onClose={() => setSurveyModalOpen(false)}
        onSuccess={handleSurveyCreated}
      />
    </>
  );
};

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<App />);
}
