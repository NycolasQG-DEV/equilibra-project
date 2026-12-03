import React, { useState } from 'react';
import { LegalModal } from '../components/LegalModal';
import { BrandMark } from '../components/BrandMark';
import '../styles/landing.css';

interface LandingViewProps {
  onGoToAuth: (mode: 'login' | 'register') => void;
}

const cycleSteps = [
  {
    title: 'Escute em ciclos',
    description: 'Organize pesquisas por grupo e acompanhe a participação durante cada coleta.',
    icon: 'fa-comments',
  },
  {
    title: 'Encontre o que pede atenção',
    description: 'O sistema analisa os resultados coletivos e destaca fatores relevantes para a equipe.',
    icon: 'fa-chart-simple',
  },
  {
    title: 'Receba caminhos de ação',
    description: 'Veja medidas relacionadas aos sinais e aprove, ajuste ou descarte cada sugestão.',
    icon: 'fa-list-check',
  },
  {
    title: 'Confira o que mudou',
    description: 'Compare ciclos compatíveis e acompanhe fatores que melhoraram ou seguem em atenção.',
    icon: 'fa-arrows-rotate',
  },
];

export const LandingView: React.FC<LandingViewProps> = ({ onGoToAuth }) => {
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: 'terms' | 'privacy' }>({
    open: false,
    tab: 'terms',
  });

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner">
          <a className="landing-brand" href="#inicio" aria-label="Equilibra, início">
            <BrandMark size={38} />
            <span className="landing-brand-copy">
              <strong>Equilibra</strong>
              <small>Escuta e prevenção no trabalho</small>
            </span>
          </a>

          <nav className="landing-nav" aria-label="Navegação principal">
            <a href="#ciclo">Como funciona</a>
            <a href="#privacidade">Privacidade</a>
            <a href="/metodologia">Metodologia</a>
          </nav>

          <div className="landing-header-actions">
            <button type="button" className="landing-login" onClick={() => onGoToAuth('login')}>Entrar</button>
            <button type="button" className="btn btn-primary landing-signup" onClick={() => onGoToAuth('register')}>
              Criar conta <i className="fa-solid fa-arrow-right" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="inicio">
        <section className="landing-hero">
          <div className="landing-hero-inner">
            <div className="landing-hero-copy">
              <span className="landing-kicker"><span /> Escuta ativa para RH e SST</span>
              <h1>Escute sua equipe.<br /><em>Saiba onde agir.</em></h1>
              <p className="landing-hero-lead">
                O Equilibra transforma pesquisas em ciclos em sinais claros: destaca fatores psicossociais que pedem atenção, sugere ações ligadas aos resultados e acompanha a evolução no próximo ciclo.
              </p>
              <div className="landing-hero-actions">
                <button type="button" className="btn btn-primary landing-cta" onClick={() => onGoToAuth('register')}>
                  Quero ouvir minha equipe <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </button>
                <a className="landing-text-link" href="#ciclo">Ver como funciona <i className="fa-solid fa-arrow-down" aria-hidden="true" /></a>
              </div>
              <p className="landing-hero-note">Resultados coletivos. Ações revisáveis. Evolução entre ciclos.</p>
            </div>

          </div>
        </section>

        <section className="landing-cycle-section" id="ciclo">
          <div className="landing-section-heading">
            <span className="landing-section-label">O DEPOIS DA PESQUISA</span>
            <h2>Descobrir o problema é só metade do trabalho.</h2>
            <p>O Equilibra reduz o retrabalho entre coleta e ação. Resultados, sinais, recomendações e acompanhamento ficam ligados ao mesmo ciclo.</p>
          </div>
          <div className="landing-cycle-steps">
            {cycleSteps.map((step, index) => (
              <article className="landing-cycle-step" key={step.title}>
                <div className="landing-step-track">
                  <span className="landing-step-icon"><i className={`fa-solid ${step.icon}`} aria-hidden="true" /></span>
                  {index < cycleSteps.length - 1 && <span className="landing-step-connector" aria-hidden="true" />}
                </div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-continuity-section">
          <div className="landing-continuity-inner">
            <div className="landing-continuity-copy">
              <span className="landing-section-label">ACOMPANHE A EVOLUÇÃO</span>
              <h2>Saiba se a situação melhorou no próximo ciclo.</h2>
              <p>Quando as pesquisas são comparáveis, o Equilibra verifica os fatores identificados antes. Se melhoraram, atualiza o sinal; se deixaram de aparecer, retira o risco do acompanhamento. Você não precisa refazer essa leitura manualmente.</p>
              <a href="#privacidade" className="landing-inline-link">Entenda como os dados são tratados <i className="fa-solid fa-arrow-right" aria-hidden="true" /></a>
            </div>
            <div className="landing-comparison" aria-label="Exemplo ilustrativo de comparação entre ciclos">
              <div className="landing-comparison-head"><span>LEITURA ENTRE CICLOS</span><span>EXEMPLO</span></div>
              <div className="landing-comparison-cycle"><span className="landing-cycle-marker">A</span><div><strong>Ciclo anterior</strong><small>Resultado consolidado</small></div><i className="fa-solid fa-check" aria-hidden="true" /></div>
              <div className="landing-comparison-connector" aria-hidden="true" />
              <div className="landing-comparison-cycle"><span className="landing-cycle-marker is-latest">B</span><div><strong>Novo ciclo</strong><small>Comparação disponível se compatível</small></div><i className="fa-solid fa-chart-line" aria-hidden="true" /></div>
              <div className="landing-comparison-result"><i className="fa-solid fa-arrow-trend-down" aria-hidden="true" /><span><strong>Fator melhorou</strong><small>O sinal é atualizado no acompanhamento.</small></span></div>
              <p>Ilustração. A comparação depende da compatibilidade e das regras de privacidade.</p>
            </div>
          </div>
        </section>

        <section className="landing-trust-section" id="privacidade">
          <div className="landing-trust-heading">
            <span className="landing-section-label">CONFIANÇA PARA AGIR</span>
            <h2>Mais clareza para RH e SST. Decisões no seu controle.</h2>
          </div>
          <div className="landing-trust-list">
            <article><span className="landing-trust-icon"><i className="fa-solid fa-user-shield" aria-hidden="true" /></span><div><h3>Resultados coletivos</h3><p>Respostas individuais não aparecem nos relatórios. Resultados só são exibidos quando atendem aos critérios de privacidade.</p></div></article>
            <article><span className="landing-trust-icon"><i className="fa-solid fa-scale-balanced" aria-hidden="true" /></span><div><h3>Método consultável</h3><p>Conheça os instrumentos, as regras de análise, as permissões e os limites das interpretações.</p><a href="/metodologia">Ver metodologia e fontes <i className="fa-solid fa-arrow-right" aria-hidden="true" /></a></div></article>
            <article><span className="landing-trust-icon"><i className="fa-solid fa-people-arrows-left-right" aria-hidden="true" /></span><div><h3>Decisão com a equipe</h3><p>O sistema sugere prioridades e ações. RH e SST podem revisar, adaptar ou descartar cada recomendação.</p></div></article>
          </div>
          <p className="landing-scope-note">A plataforma apoia o acompanhamento de riscos psicossociais. Não emite laudo, diagnóstico clínico ou certificação automática de conformidade.</p>
        </section>

        <section className="landing-final-cta">
          <div><span className="landing-section-label">EQUILIBRA</span><h2>Comece pelo próximo ciclo.</h2><p>Organize a escuta e mantenha cada etapa ligada ao que veio antes.</p></div>
          <button type="button" className="landing-final-button" onClick={() => onGoToAuth('register')}>Criar conta <i className="fa-solid fa-arrow-right" aria-hidden="true" /></button>
        </section>
      </main>

      <footer className="landing-footer">
        <a className="landing-brand landing-footer-brand" href="#inicio" aria-label="Equilibra, voltar ao início"><BrandMark size={30} /><span className="landing-brand-copy"><strong>Equilibra</strong><small>Escuta e prevenção no trabalho</small></span></a>
        <p>Plataforma de apoio à gestão de riscos psicossociais.</p>
        <div className="landing-footer-links">
          <a href="/metodologia">Metodologia</a>
          <button type="button" onClick={() => setLegalModal({ open: true, tab: 'terms' })}>Termos de uso</button>
          <button type="button" onClick={() => setLegalModal({ open: true, tab: 'privacy' })}>Privacidade</button>
        </div>
      </footer>

      <LegalModal isOpen={legalModal.open} initialTab={legalModal.tab} onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))} />
    </div>
  );
};
