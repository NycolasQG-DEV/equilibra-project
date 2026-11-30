/**
 * AIPet.tsx — Equi, o assistente flutuante da Equilibra
 * Flutua no canto inferior-direito, faz tour de onboarding e chat via Groq.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import '../styles/ai-pet.css';
import { post } from '../core/api';

// ── Tipos ──────────────────────────────────────────────────────────────────
interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface TourStep {
  title: string;
  text: string;
  route?: string;
  targetSelector?: string; // CSS selector do elemento a destacar
  fallbackSelector?: string; // Fallback (ex: item da sidebar)
  position?: 'center' | 'left' | 'right' | 'bottom';
}

interface AIPetProps {
  currentRoute: string;
  companyName?: string;
  onNavigate?: (route: string) => void;
}

// ── Tour steps (baseado na rotina padrão NR-1) ─────────────────────────────
const TOUR_STEPS: TourStep[] = [
  {
    title: 'Olá! Eu sou o Equi 👋',
    text: 'Vou te guiar pela rotina padrão da Equilibra — do cadastro da equipe até o plano de ação 5W2H. Você pode pular a qualquer momento.',
    route: 'hoje',
    position: 'center',
  },
  {
    title: 'Empresa Ativa & Contexto',
    text: 'Aqui você alterna rapidamente entre CNPJs ou acessa o cadastro e contexto organizacional da empresa.',
    route: 'hoje',
    targetSelector: '[data-tour="company-switch"]',
    fallbackSelector: '[data-nav="hoje"]',
    position: 'right',
  },
  {
    title: 'Painel Hoje (Visão Geral)',
    text: 'Acompanhe os KPIs diários, quórum de privacidade (mín. 5 respostas/setor), coletas ativas e planos recomendados.',
    route: 'hoje',
    targetSelector: '[data-nav="hoje"]',
    position: 'right',
  },
  {
    title: 'Equipe, Setores & Planilha',
    text: 'Cadastre setores/GHEs e importe colaboradores em massa via planilha .xlsx ou .csv com validação automática.',
    route: 'organizacao',
    targetSelector: '[data-tour="import-sheet"]',
    fallbackSelector: '[data-nav="organizacao"]',
    position: 'bottom',
  },
  {
    title: 'Pesquisas HSE-IT',
    text: 'Crie ciclos de escuta anônima, copie o link público ou exporte convites individuais em CSV para sua equipe.',
    route: 'pesquisas',
    targetSelector: '[data-tour="new-survey"]',
    fallbackSelector: '[data-nav="pesquisas"]',
    position: 'bottom',
  },
  {
    title: 'Resultados & Dossiê NR-1',
    text: 'Ao encerrar um ciclo, veja o semáforo por dimensão, hipóteses técnicas e exporte o Dossiê PDF ou Planilha Excel.',
    route: 'resultados',
    targetSelector: '[data-nav="resultados"]',
    position: 'right',
  },
  {
    title: 'Matriz 5×5 & Evidências AEP',
    text: 'Classifique achados psicossociais (Severidade × Probabilidade) e registre evidências de campo e entrevistas.',
    route: 'riscos',
    targetSelector: '[data-tour="risk-tabs"]',
    fallbackSelector: '[data-nav="riscos"]',
    position: 'bottom',
  },
  {
    title: 'Plano de Ação 5W2H em Etapas',
    text: 'Crie ações preventivas passo a passo (O quê, Por quê, Onde, Quem, Quando, Como) e afira a eficácia conforme a NR-1.',
    route: 'acoes',
    targetSelector: '[data-tour="new-action"]',
    fallbackSelector: '[data-nav="acoes"]',
    position: 'bottom',
  },
  {
    title: 'Tudo pronto para começar! 🚀',
    text: 'Estou sempre por aqui no canto da tela para tirar dúvidas sobre NR-1, HSE-IT ou para refazer este tour quando quiser.',
    route: 'hoje',
    position: 'center',
  },
];

const TOUR_KEY = 'equilibra_tour_done';
const CHAT_OPEN_KEY = 'equilibra_chat_ever_opened';

// ── Componente principal ───────────────────────────────────────────────────
export const AIPet: React.FC<AIPetProps> = ({ currentRoute, companyName, onNavigate }) => {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  // Tour
  const [tourActive, setTourActive] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ── Tour: inicializa automaticamente para novos usuários ──────────────
  useEffect(() => {
    const tourDone = localStorage.getItem(TOUR_KEY);
    if (!tourDone) {
      // Aguarda um pouco para a UI renderizar
      const timer = setTimeout(() => setTourActive(true), 1200);
      return () => clearTimeout(timer);
    }
  }, []);

  // ── Tour: destaca o elemento alvo do passo ────────────────────────────
  useEffect(() => {
    if (!tourActive) {
      setHighlightRect(null);
      return;
    }
    const step = TOUR_STEPS[tourStep];
    if (step?.targetSelector) {
      const el = document.querySelector(step.targetSelector);
      if (el) {
        setHighlightRect(el.getBoundingClientRect());
      } else {
        setHighlightRect(null);
      }
    } else {
      setHighlightRect(null);
    }
  }, [tourActive, tourStep]);

  // ── Tour: atualiza rect no resize/scroll ─────────────────────────────
  useEffect(() => {
    if (!tourActive) return;
    const step = TOUR_STEPS[tourStep];
    if (!step?.targetSelector) return;

    const updateRect = () => {
      const el = document.querySelector(step.targetSelector!);
      if (el) setHighlightRect(el.getBoundingClientRect());
    };

    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);
    return () => {
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [tourActive, tourStep]);

  // ── Scroll para última mensagem ───────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // ── Mensagem de boas-vindas no primeiro chat ──────────────────────────
  const handleOpenChat = useCallback(() => {
    setIsChatOpen(true);
    setHasUnread(false);
    if (!localStorage.getItem(CHAT_OPEN_KEY) && messages.length === 0) {
      localStorage.setItem(CHAT_OPEN_KEY, 'true');
      setMessages([
        {
          role: 'assistant',
          content: 'Oi! 👋 Sou o Equi, seu assistente de NR-1. Me pergunte sobre pesquisas, riscos psicossociais, HSE-IT, planos de ação ou como usar a plataforma. Como posso ajudar?',
        },
      ]);
    }
    setTimeout(() => textareaRef.current?.focus(), 100);
  }, [messages.length]);

  // ── Enviar mensagem ───────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    if (!text || isLoading) return;

    const newMessages: Message[] = [...messages, { role: 'user', content: text }];
    setMessages(newMessages);
    setInputValue('');
    setIsLoading(true);
    setIsSpeaking(false);

    try {
      const response = await post<{ reply: string }>('/assistant/chat', {
        messages: newMessages,
        context: { route: currentRoute, companyName: companyName || '' },
      });
      const reply = response?.reply || 'Desculpe, não consegui gerar uma resposta agora.';
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
      setIsSpeaking(true);
      setTimeout(() => setIsSpeaking(false), 1500);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Ops, estou temporariamente indisponível. Tente novamente em instantes.' },
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [inputValue, isLoading, messages, currentRoute, companyName]);

  // ── Enter para enviar (Shift+Enter = nova linha) ──────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  // ── Tour: avançar passo ───────────────────────────────────────────────
  const handleTourNext = useCallback(() => {
    if (tourStep < TOUR_STEPS.length - 1) {
      setTourStep((s) => s + 1);
    } else {
      // Finalizar tour
      localStorage.setItem(TOUR_KEY, 'true');
      setTourActive(false);
      setTourStep(0);
      // Abre o chat com mensagem de boas-vindas
      setTimeout(() => {
        setHasUnread(true);
      }, 600);
    }
  }, [tourStep]);

  const handleTourSkip = useCallback(() => {
    localStorage.setItem(TOUR_KEY, 'true');
    setTourActive(false);
    setTourStep(0);
  }, []);

  // ── Calcula posição do balão do tour ──────────────────────────────────
  const getTourBubbleStyle = (): React.CSSProperties => {
    const step = TOUR_STEPS[tourStep];
    if (!step?.targetSelector || !highlightRect) {
      // Centralizado
      return {
        bottom: 110,
        right: 24,
      };
    }
    // Posiciona à direita do elemento destacado
    const top = Math.min(
      Math.max(highlightRect.top, 10),
      window.innerHeight - 260,
    );
    return {
      top,
      left: highlightRect.right + 16,
    };
  };

  // ── Render: Tour Overlay ───────────────────────────────────────────────
  const renderTour = () => {
    if (!tourActive) return null;
    const step = TOUR_STEPS[tourStep];
    const isLast = tourStep === TOUR_STEPS.length - 1;

    return (
      <div className="equi-tour-overlay" role="dialog" aria-modal="true" aria-label="Tour de boas-vindas">
        <div className="equi-tour-backdrop" onClick={handleTourSkip} />

        {/* Anel de highlight */}
        {highlightRect && (
          <div
            className="equi-highlight-ring"
            style={{
              top: highlightRect.top - 4,
              left: highlightRect.left - 4,
              width: highlightRect.width + 8,
              height: highlightRect.height + 8,
            }}
          />
        )}

        {/* Balão do tour */}
        <div className="equi-tour-bubble" style={getTourBubbleStyle()}>
          <div className="equi-tour-equi" aria-hidden="true">🤖</div>
          <div className="equi-tour-step-label">
            Passo {tourStep + 1} de {TOUR_STEPS.length}
          </div>
          <div className="equi-tour-title">{step.title}</div>
          <div className="equi-tour-text">{step.text}</div>

          <div className="equi-tour-actions">
            {/* Dots */}
            <div className="equi-tour-dots" aria-hidden="true">
              {TOUR_STEPS.map((_, i) => (
                <div
                  key={i}
                  className={`equi-tour-dot ${i === tourStep ? 'equi-tour-dot--active' : ''}`}
                />
              ))}
            </div>

            <button
              type="button"
              className="equi-tour-skip"
              onClick={handleTourSkip}
            >
              Pular
            </button>

            <button
              type="button"
              className="equi-tour-next"
              onClick={handleTourNext}
            >
              {isLast ? 'Começar! 🚀' : 'Próximo →'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ── Render: Painel de chat ─────────────────────────────────────────────
  const renderChat = () => {
    if (!isChatOpen) return null;

    return (
      <div className="equi-panel" role="dialog" aria-modal="true" aria-label="Chat com Equi">
        {/* Header */}
        <div className="equi-panel-header">
          <div className="equi-panel-avatar" aria-hidden="true">🤖</div>
          <div className="equi-panel-title">
            <strong>Equi</strong>
            <span>Assistente NR-1 · Sempre disponível</span>
          </div>
          <button
            type="button"
            className="equi-panel-close"
            onClick={() => setIsChatOpen(false)}
            aria-label="Fechar assistente"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        {/* Mensagens */}
        <div className="equi-messages" role="log" aria-live="polite" aria-label="Conversa com Equi">
          {messages.map((msg, i) => (
            <div key={i} className={`equi-msg equi-msg--${msg.role}`}>
              {msg.role === 'assistant' && (
                <div className="equi-msg-icon" aria-hidden="true">🤖</div>
              )}
              <div className="equi-bubble">{msg.content}</div>
            </div>
          ))}

          {isLoading && (
            <div className="equi-msg equi-msg--assistant">
              <div className="equi-msg-icon" aria-hidden="true">🤖</div>
              <div className="equi-bubble equi-typing" aria-label="Equi está digitando">
                <div className="equi-dot" />
                <div className="equi-dot" />
                <div className="equi-dot" />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="equi-input-area">
          <textarea
            ref={textareaRef}
            className="equi-textarea"
            placeholder="Pergunte sobre NR-1, HSE-IT, riscos…"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              // Auto-resize
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 100)}px`;
            }}
            onKeyDown={handleKeyDown}
            rows={1}
            aria-label="Digite sua mensagem"
          />
          <button
            type="button"
            className="equi-send-btn"
            onClick={handleSend}
            disabled={!inputValue.trim() || isLoading}
            aria-label="Enviar mensagem"
          >
            <i className="fa-solid fa-paper-plane" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  // ── Render principal ───────────────────────────────────────────────────
  return (
    <>
      {renderTour()}

      <div className="equi-root">
        {renderChat()}

        {/* Avatar flutuante */}
        <button
          type="button"
          className="equi-trigger"
          onClick={isChatOpen ? () => setIsChatOpen(false) : handleOpenChat}
          aria-label={isChatOpen ? 'Fechar assistente Equi' : 'Abrir assistente Equi'}
          aria-expanded={isChatOpen}
          title="Equi — Assistente NR-1"
        >
          <div className={`equi-avatar ${isSpeaking ? 'equi-avatar--speaking' : ''}`}>
            🤖
          </div>
          {hasUnread && !isChatOpen && (
            <div className="equi-badge" aria-label="Nova mensagem">1</div>
          )}
        </button>
      </div>
    </>
  );
};
