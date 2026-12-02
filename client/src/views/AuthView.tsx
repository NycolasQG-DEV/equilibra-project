import React, { useEffect, useState } from 'react';
import { get, post } from '../core/api';
import { LegalModal } from '../components/LegalModal';
import { BrandMark } from '../components/BrandMark';
import type { Account } from '../../../types';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  onBack?: () => void;
  onLogin: (account: Account & { token?: string }) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ initialMode = 'login', onBack, onLogin }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loginAccounts, setLoginAccounts] = useState<Array<{ id: string; company: string }>>([]);
  const [selectedLoginAccount, setSelectedLoginAccount] = useState('');
  const invitationToken = new URLSearchParams(window.location.search).get('invite') || '';
  const [invitationInfo, setInvitationInfo] = useState<{ email: string; company: string; role: string } | null>(null);
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: 'terms' | 'privacy' }>({
    open: false,
    tab: 'terms',
  });

  useEffect(() => {
    if (!invitationToken) return;
    setMode('register');
    get<{ email: string; company: string; role: string }>(`/auth/invite-info?token=${encodeURIComponent(invitationToken)}`)
      .then((info) => { setInvitationInfo(info); setEmail(info.email); setCompany(info.company); })
      .catch((err: any) => setError(err?.message || 'Convite inválido ou expirado.'));
  }, [invitationToken]);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setRegisterStep(1);
    setError(null);
    setLoginAccounts([]);
    setSelectedLoginAccount('');
  };

  const handleNextStep = () => {
    setError(null);
    if (!name.trim() || !company.trim()) {
      setError('Informe seu nome e o nome da empresa para continuar.');
      return;
    }
    setRegisterStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && registerStep === 1) {
      handleNextStep();
      return;
    }
    if (mode === 'register' && !acceptedTerms) {
      setError('Você precisa aceitar os Termos de Uso e a Política de Privacidade (LGPD).');
      return;
    }
    if (mode === 'login' && !password) {
      setError('Informe sua senha.');
      return;
    }
    if (mode === 'register' && password.length < 10) {
      setError('A senha deve ter pelo menos 10 caracteres.');
      return;
    }

    try {
      setLoading(true);
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email, password, ...(selectedLoginAccount ? { accountId: selectedLoginAccount } : {}) }
          : { email, password, name, company, acceptedTerms: true, ...(invitationToken ? { invitationToken } : {}) };

      const account = await post<Account & { token?: string }>(endpoint, payload);
      setLoginAccounts([]);
      onLogin(account);
    } catch (err: any) {
      setError(err?.message || 'Erro de autenticação. Verifique os dados informados.');
      const candidates = err?.data?.accounts;
      if (mode === 'login' && Array.isArray(candidates)) {
        setLoginAccounts(candidates);
        setSelectedLoginAccount(candidates[0]?.id || '');
      }
    } finally {
      setLoading(false);
    }
  };

  const passwordValid = password.length >= 10;

  return (
    <div className="auth-page-bg">
      <div className="w-full max-w-md space-y-6 px-4">
        {/* Logo e Branding */}
        <div className="text-center">
          <BrandMark size={64} className="mx-auto mb-3" />
          <h1 className="text-2xl font-bold color-text-primary tracking-tight m-0">Equilibra</h1>
          <p className="text-xs color-text-secondary mt-1">
            Gestão de Riscos Psicossociais e Conformidade NR-1
          </p>
        </div>

        {/* Card de Auth */}
        <div className="auth-card-elevated space-y-5">
          {invitationToken && <div className="notice-box notice-box--info"><i className="fa-solid fa-envelope notice-icon" aria-hidden="true" /><span>{invitationInfo ? `Convite para ${invitationInfo.company} · ${invitationInfo.role === 'action_responsible' ? 'Responsável por medidas' : invitationInfo.role}` : 'Validando convite da equipe…'}</span></div>}
          {/* Tabs de Modo */}
          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Criar Conta
            </button>
          </div>

          {/* Indicador de etapa no cadastro */}
          {mode === 'register' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-primary">
                  {registerStep === 1 ? 'Etapa 1 de 2 · Seus dados' : 'Etapa 2 de 2 · Acesso seguro'}
                </span>
                <span className="color-text-muted">{registerStep === 1 ? '50%' : '100%'}</span>
              </div>
              <div className="app-progress-track is-compact" role="progressbar" aria-label="Etapa do cadastro" aria-valuemin={0} aria-valuemax={100} aria-valuenow={registerStep === 1 ? 50 : 100}>
                <div
                  className="app-progress-fill"
                  style={{ width: registerStep === 1 ? '50%' : '100%' }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 bg-danger-subtle border border-danger rounded-lg text-xs text-danger flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation flex-shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && registerStep === 1 && (
              <>
                <div>
                  <label className="label text-xs font-semibold block mb-1.5">Seu Nome Completo *</label>
                  <input
                    type="text"
                    className="input w-full text-sm"
                    placeholder="Ex: Ana Paula (SST / RH)"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                    required
                  />
                </div>
                <div>
                  <label className="label text-xs font-semibold block mb-1.5">Nome da Empresa *</label>
                  <input
                    type="text"
                    className="input w-full text-sm"
                    placeholder="Razão social ou nome fantasia"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    required
                  />
                  <p className="text-[11px] color-text-muted mt-1">
                    Você poderá adicionar outros CNPJs ou empresas clientes depois.
                  </p>
                </div>
                <button type="submit" className="btn btn-primary w-full font-semibold">
                  Continuar <i className="fa-solid fa-arrow-right ml-1.5" aria-hidden="true" />
                </button>
              </>
            )}

            {(mode === 'login' || (mode === 'register' && registerStep === 2)) && (
              <>
                {mode === 'login' && loginAccounts.length > 0 && (
                  <label className="block">
                    <span className="label text-xs font-semibold block mb-1.5">Empresa para acessar</span>
                    <select className="input w-full text-sm" value={selectedLoginAccount} onChange={(event) => setSelectedLoginAccount(event.target.value)}>
                      {loginAccounts.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.company}</option>)}
                    </select>
                  </label>
                )}
                <div>
                  <label className="label text-xs font-semibold block mb-1.5">E-mail corporativo *</label>
                  <input
                    type="email"
                    className="input w-full text-sm"
                    placeholder="gestor@empresa.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <label className="label text-xs font-semibold block mb-1.5">Senha *</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="input w-full text-sm pr-10"
                      placeholder="Mínimo de 10 caracteres"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={10}
                    />
                    <button
                      type="button"
                      className="btn-password-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                      tabIndex={-1}
                      aria-label={showPassword ? 'Ocultar senha' : 'Exibir senha'}
                    >
                      <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
                    </button>
                  </div>
                  {mode === 'register' && (
                    <div className="flex items-center gap-1.5 mt-1.5 text-[11px]">
                      <i
                        className={`fa-solid ${passwordValid ? 'fa-circle-check text-success' : 'fa-circle text-muted'}`}
                        aria-hidden="true"
                      />
                      <span className={passwordValid ? 'text-success font-medium' : 'color-text-muted'}>
                        Mínimo de 10 caracteres ({password.length}/10)
                      </span>
                    </div>
                  )}
                </div>

                {mode === 'register' && (
                  <label className="flex items-start gap-2 text-[11px] color-text-secondary cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                    />
                    <span>
                      Li e concordo com os{' '}
                      <button
                        type="button"
                        className="underline text-primary font-medium bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => setLegalModal({ open: true, tab: 'terms' })}
                      >
                        Termos de Uso
                      </button>{' '}
                      e a{' '}
                      <button
                        type="button"
                        className="underline text-primary font-medium bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
                      >
                        Política de Privacidade (LGPD)
                      </button>
                      .
                    </span>
                  </label>
                )}

                <div className="flex items-center gap-2 pt-1">
                  {mode === 'register' && (
                    <button
                      type="button"
                      className="btn btn-secondary font-medium"
                      onClick={() => { setRegisterStep(1); setError(null); }}
                      disabled={loading}
                    >
                      <i className="fa-solid fa-arrow-left" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="btn btn-primary flex-1 font-semibold"
                    disabled={loading}
                  >
                    {loading ? (
                      <><i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden="true" /> Aguarde...</>
                    ) : mode === 'login' ? (
                      <><i className="fa-solid fa-right-to-bracket mr-2" aria-hidden="true" /> Entrar na Plataforma</>
                    ) : (
                      <><i className="fa-solid fa-user-plus mr-2" aria-hidden="true" /> Criar Conta &amp; Começar</>
                    )}
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Aviso de Sigilo */}
          <div className="pt-3 border-t border-border text-[11px] color-text-muted text-center space-y-2">
            <p className="m-0">Ambiente seguro com sigilo e respostas 100% anônimas.</p>
            {onBack && (
              <button type="button" className="btn btn-ghost btn-xs" onClick={onBack}>
                <i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" /> Voltar para o início
              </button>
            )}
          </div>
        </div>
      </div>
      <LegalModal
        isOpen={legalModal.open}
        initialTab={legalModal.tab}
        onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
