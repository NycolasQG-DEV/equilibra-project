import React, { useState } from 'react';
import { LegalModal } from '../components/LegalModal';

interface LandingViewProps {
  onGoToAuth: (mode: 'login' | 'register') => void;
}

export const LandingView: React.FC<LandingViewProps> = ({ onGoToAuth }) => {
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: 'terms' | 'privacy' }>({
    open: false,
    tab: 'terms',
  });
  const plans = [
    {
      name: 'Essencial',
      price: 'R$ 149',
      period: '/mês',
      desc: 'Para empresas que gerenciam a própria equipe interna.',
      features: ['1 empresa (CNPJ)', 'Até 50 colaboradores', '3 GHEs / grupos', '2 usuários gestores', 'HSE-IT + Dossiê PDF'],
      highlighted: false,
    },
    {
      name: 'Consultor Pro',
      price: 'R$ 349',
      period: '/mês',
      desc: 'Ideal para profissionais autônomos e consultorias SST.',
      features: ['Até 10 empresas clientes', 'Até 500 colaboradores', '50 GHEs / grupos', '5 usuários na equipe', 'Matriz 5×5 + IA 5W2H + RT'],
      highlighted: true,
    },
    {
      name: 'Consultoria Scale',
      price: 'R$ 799',
      period: '/mês',
      desc: 'Para assessorias e clínicas de SST com alta carteira.',
      features: ['Até 50 empresas clientes', 'Até 2.500 colaboradores', '250 GHEs / grupos', '15 usuários na equipe', 'API de sincronização RH'],
      highlighted: false,
    },
  ];

  return (
    <div className="min-h-screen bg-surface-subtle color-text-primary flex flex-col">
      {/* Header */}
      <header className="bg-surface border-b border-border sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center shadow-sm">
              <i className="fa-solid fa-scale-balanced" aria-hidden="true" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight block leading-none">Equilibra</span>
              <span className="text-[11px] color-text-muted">SST & Riscos Psicossociais</span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium color-text-secondary">
            <a href="#como-funciona" className="hover:color-text-primary no-underline">Como funciona</a>
            <a href="#recursos" className="hover:color-text-primary no-underline">Recursos NR-1</a>
            <a href="#planos" className="hover:color-text-primary no-underline">Planos</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm font-medium"
              onClick={() => onGoToAuth('login')}
            >
              Entrar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm font-semibold"
              onClick={() => onGoToAuth('register')}
            >
              Criar Conta
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-surface border-b border-border py-16 px-6">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          <span className="badge badge-primary text-xs px-3 py-1">
            NR-1 • Riscos Psicossociais no PGR • Multi-Empresa
          </span>
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight color-text-primary leading-tight max-w-3xl mx-auto m-0">
            O braço direito do profissional de SST na coleta e devolutiva da NR-1.
          </h1>
          <p className="text-base md:text-lg color-text-secondary max-w-2xl mx-auto leading-relaxed">
            Gerencie múltiplas empresas clientes, aplique questionários HSE-IT com anonimato garantido,
            gere hipóteses e planos de ação 5W2H com IA e exporte o dossiê pronto para o PGR.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              className="btn btn-primary btn-lg font-semibold"
              onClick={() => onGoToAuth('register')}
            >
              <i className="fa-solid fa-rocket mr-2" aria-hidden="true" />
              Começar Agora
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg font-medium"
              onClick={() => onGoToAuth('login')}
            >
              Já tenho conta
            </button>
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="py-14 px-6">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold m-0">Fluxo simples, do cadastro ao dossiê PGR</h2>
            <p className="text-sm color-text-secondary m-0">Sem planilhas soltas e sem risco de exposição individual.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            {[
              { step: '01', icon: 'fa-building-user', title: 'Empresas & GHEs', desc: 'Cadastre os CNPJs clientes, cargos, setores e o Responsável Técnico (CREA/CRM/CRP).' },
              { step: '02', icon: 'fa-paper-plane', title: 'Coleta Anônima', desc: 'Dispare links únicos por e-mail ou copie para envio rápido. Quórum mínimo de 5 respostas.' },
              { step: '03', icon: 'fa-wand-magic-sparkles', title: 'IA + Matriz 5×5', desc: 'A IA estrutura hipóteses técnicas e medidas 5W2H para você revisar e aprovar.' },
              { step: '04', icon: 'fa-file-pdf', title: 'Dossiê PGR', desc: 'Exporte PDF auditável com hash SHA-256, GHEs, matriz de risco e assinatura do RT.' },
            ].map((item) => (
              <div key={item.step} className="card p-5 bg-surface border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <i className={`fa-solid ${item.icon}`} aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold color-text-muted">{item.step}</span>
                </div>
                <h3 className="font-semibold text-base m-0">{item.title}</h3>
                <p className="text-xs color-text-secondary leading-relaxed m-0">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Recursos */}
      <section id="recursos" className="py-14 px-6 bg-surface border-y border-border">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <h3 className="font-semibold text-base m-0 flex items-center gap-2">
              <i className="fa-solid fa-shield-halved text-success" aria-hidden="true" />
              Sigilo e LGPD por padrão
            </h3>
            <p className="text-xs color-text-secondary leading-relaxed m-0">
              Nenhuma resposta individual é exibida. Subgrupos com menos de 5 respostas ou sobreposição quase idêntica são suprimidos automaticamente.
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold text-base m-0 flex items-center gap-2">
              <i className="fa-solid fa-clipboard-check text-primary" aria-hidden="true" />
              Método e fontes abertos
            </h3>
            <p className="text-xs color-text-secondary leading-relaxed m-0">
              Consulte origem, licença, evidências e limites dos roteiros e do indicador HSE. Questionários apoiam a avaliação técnica; não certificam conformidade.
            </p>
            <a href="/metodologia" className="text-xs text-primary underline">Ver metodologia e permissões</a>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold text-base m-0 flex items-center gap-2">
              <i className="fa-solid fa-layer-group text-warning" aria-hidden="true" />
              Painel Multi-Empresa
            </h3>
            <p className="text-xs color-text-secondary leading-relaxed m-0">
              Troque de empresa cliente em 1 clique no menu lateral, mantendo dados, GHEs, pesquisas e relatórios 100% isolados por CNPJ.
            </p>
          </div>
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="py-16 px-6 flex-1">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold m-0">Planos transparentes via Mercado Pago</h2>
            <p className="text-sm color-text-secondary m-0">Escolha o plano ideal para sua empresa ou carteira de clientes SST.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((p) => (
              <div
                key={p.name}
                className={`card p-6 bg-surface flex flex-col justify-between space-y-6 ${
                  p.highlighted ? 'border-2 border-primary shadow-md' : 'border border-border'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-lg m-0">{p.name}</h3>
                    {p.highlighted && <span className="badge badge-primary text-[10px]">Mais popular</span>}
                  </div>
                  <p className="text-xs color-text-secondary m-0">{p.desc}</p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-bold color-text-primary">{p.price}</span>
                    <span className="text-xs color-text-muted">{p.period}</span>
                  </div>
                  <ul className="space-y-2 text-xs color-text-secondary list-none p-0 m-0">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <i className="fa-solid fa-check text-success text-[11px]" aria-hidden="true" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  className={`btn w-full font-semibold ${p.highlighted ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => onGoToAuth('register')}
                >
                  Começar com {p.name}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-surface border-t border-border py-6 px-6 text-center text-xs color-text-muted space-y-2">
        <p className="m-0">
          Equilibra — Plataforma de Apoio à Gestão de Riscos Psicossociais (NR-1 / NR-17).
        </p>
        <div className="flex items-center justify-center gap-4">
          <a href="/metodologia" className="underline color-text-secondary hover:color-text-primary">Metodologia e fontes</a>
          <button
            type="button"
            className="underline bg-transparent border-0 p-0 cursor-pointer color-text-secondary hover:color-text-primary text-xs"
            onClick={() => setLegalModal({ open: true, tab: 'terms' })}
          >
            Termos de Uso
          </button>
          <button
            type="button"
            className="underline bg-transparent border-0 p-0 cursor-pointer color-text-secondary hover:color-text-primary text-xs"
            onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
          >
            Política de Privacidade (LGPD)
          </button>
        </div>
      </footer>
      <LegalModal
        isOpen={legalModal.open}
        initialTab={legalModal.tab}
        onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
