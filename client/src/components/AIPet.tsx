/**
 * AIPet.tsx — Equi, o assistente flutuante da Equilibra
 *
 * Tour em 2 fases:
 *   FASE 1 (overview)  — apresenta as páginas uma a uma. Bloqueia cliques no
 *                        fundo (inclusive no alvo em spotlight) para que o usuário
 *                        apenas navegue pelo balão. Termina com convite.
 *   FASE 2 (guided)    — tutorial interativo: valida pré-condições em tempo real,
 *                        libera clique SOMENTE na área/modal destacado e guia
 *                        desde o cadastro da equipe (≥5) até a coleta aberta.
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import '../styles/ai-pet.css';
import { ApiError, post } from '../core/api';
import { useTourReadiness, MIN_MEMBERS_PER_SECTOR } from '../hooks/useTourReadiness';

// ── Tipos ──────────────────────────────────────────────────────────────────
interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface StepContext {
  memberCount: number;
  sectorCount: number;
  hasEnoughMembers: boolean;
  missingMembers: number;
  activeSurveyCount: number;
  memberModalOpen: boolean;
  importModalOpen: boolean;
  surveyModalOpen: boolean;
  surveyStep2Visible: boolean;
  surveyStep3Visible: boolean;
}

interface TourStep {
  id: string;
  metaLabel?: string;
  title: string | ((ctx: StepContext) => string);
  text: string | ((ctx: StepContext) => string);
  route?: string;
  targetSelector?: string;
  fallbackSelector?: string;
  position?: 'center' | 'left' | 'right' | 'bottom';
  isInvite?: boolean;
}

type GuidedStepId =
  | 'g-check'
  | 'g-need-team'
  | 'g-add-import'
  | 'g-add-manual'
  | 'g-enough'
  | 'g-survey-btn'
  | 'g-modal-s1'
  | 'g-modal-s2'
  | 'g-modal-s3'
  | 'g-done';

interface GuidedStep {
  id: GuidedStepId;
  metaLabel: string;
  title: string | ((ctx: StepContext) => string);
  text: string | ((ctx: StepContext) => string);
  route: string;
  targetSelector?: string | ((ctx: StepContext) => string | undefined);
  fallbackSelector?: string;
  position?: 'center' | 'left' | 'right' | 'bottom';
  interactive?: boolean;
  waitForAction?: boolean | ((ctx: StepContext) => boolean);
  nextLabel?: string | ((ctx: StepContext) => string);
  nextId?: GuidedStepId;
  altId?: GuidedStepId | ((ctx: StepContext) => GuidedStepId | undefined);
  altLabel?: string | ((ctx: StepContext) => string | undefined);
  autoAdvance?: (ctx: StepContext) => { advance: boolean; nextId?: GuidedStepId };
  guard?: (ctx: StepContext) => string | null;
}

interface AIPetProps {
  currentRoute: string;
  userId: string;
  companyName?: string;
  onNavigate?: (route: string) => void;
}

// ── Fase 1: Tour das Páginas (textos curtos e diretos) ─────────────────────
const OVERVIEW_STEPS: TourStep[] = [
  {
    id: 'welcome',
    metaLabel: 'Início',
    title: 'Oi! Eu sou o Equi 👋',
    text: 'Vou te mostrar o essencial da plataforma em segundos.',
    route: 'hoje',
    position: 'center',
  },
  {
    id: 'company',
    metaLabel: 'Empresa',
    title: 'Empresa Ativa',
    text: 'Troque de CNPJ ou atualize o contexto da organização aqui.',
    route: 'hoje',
    targetSelector: '[data-tour="company-switch"]',
    fallbackSelector: '[data-nav="hoje"]',
    position: 'right',
  },
  {
    id: 'dashboard',
    metaLabel: 'Hoje',
    title: 'Painel Geral',
    text: 'Acompanhe coletas ativas, adesão e ações em andamento.',
    route: 'hoje',
    targetSelector: '[data-nav="hoje"]',
    position: 'right',
  },
  {
    id: 'org',
    metaLabel: '1 · Equipe',
    title: 'Equipe & Setores',
    text: (ctx) =>
      ctx.memberCount === 0
        ? 'Nossa, ninguém cadastrado ainda! Adicione sua equipe ou importe uma planilha.'
        : `Você já tem **${ctx.memberCount}** na equipe. Organize setores ou importe planilhas aqui.`,
    route: 'organizacao',
    targetSelector: '[data-tour="import-sheet"]',
    fallbackSelector: '[data-nav="organizacao"]',
    position: 'bottom',
  },
  {
    id: 'surveys',
    metaLabel: '2 · Coleta',
    title: 'Pesquisas HSE-IT',
    text: 'Lance pesquisas anônimas e compartilhe o link ou convites CSV.',
    route: 'pesquisas',
    targetSelector: '[data-tour="new-survey"]',
    fallbackSelector: '[data-nav="pesquisas"]',
    position: 'bottom',
  },
  {
    id: 'results',
    metaLabel: '3 · Resultados',
    title: 'Resultados do ciclo',
    text: 'Veja o resultado consolidado. A plataforma também destaca sinais e sugere próximos passos.',
    route: 'resultados',
    targetSelector: '[data-nav="resultados"]',
    position: 'right',
  },
  {
    id: 'risks',
    metaLabel: '4 · Riscos',
    title: 'Sinais e avaliação técnica',
    text: 'Revise os sinais encontrados. Confirme o contexto antes de iniciar uma avaliação técnica.',
    route: 'riscos',
    targetSelector: '[data-tour="risk-tabs"]',
    fallbackSelector: '[data-nav="riscos"]',
    position: 'bottom',
  },
  {
    id: 'actions',
    metaLabel: '5 · Ações',
    title: 'Medidas preventivas',
    text: 'Acompanhe medidas, responsáveis e revisões de eficácia entre ciclos.',
    route: 'acoes',
    targetSelector: '[data-tour="new-action"]',
    fallbackSelector: '[data-nav="acoes"]',
    position: 'bottom',
  },
  {
    id: 'invite',
    metaLabel: 'Prática',
    title: 'Criar sua 1ª coleta agora?',
    text: 'Te guio na prática, liberando só onde você precisa clicar!',
    route: 'hoje',
    position: 'center',
    isInvite: true,
  },
];

// ── Fase 2: Tutorial Guiado Interativo (textos curtos) ─────────────────────
const GUIDED_STEPS: Record<GuidedStepId, GuidedStep> = {
  'g-check': {
    id: 'g-check',
    metaLabel: 'Equipe',
    title: (ctx) =>
      ctx.memberCount === 0
        ? 'Equipe ainda zerada 👀'
        : ctx.hasEnoughMembers
          ? 'Equipe pronta! 🎉'
          : 'Quase lá!',
    text: (ctx) =>
      ctx.memberCount === 0
        ? `Nossa, você ainda não cadastrou ninguém! Precisamos de **${MIN_MEMBERS_PER_SECTOR} pessoas** para a pesquisa.`
        : ctx.hasEnoughMembers
          ? `Show! Você já tem **${ctx.memberCount} pessoas**. Podemos criar a pesquisa direto!`
          : `Faltam só **${ctx.missingMembers}** ${ctx.missingMembers === 1 ? 'pessoa' : 'pessoas'} para atingir o mínimo de ${MIN_MEMBERS_PER_SECTOR}.`,
    route: 'organizacao',
    position: 'center',
    nextId: 'g-need-team',
    nextLabel: (ctx) => (ctx.hasEnoughMembers ? 'Criar pesquisa →' : 'Cadastrar equipe →'),
    guard: () => null,
  },

  'g-need-team': {
    id: 'g-need-team',
    metaLabel: 'Equipe',
    title: (ctx) =>
      ctx.memberCount === 0
        ? 'Como prefere cadastrar?'
        : `Faltam ${ctx.missingMembers} ${ctx.missingMembers === 1 ? 'pessoa' : 'pessoas'}`,
    text: 'Importe uma planilha (.xlsx/.csv) de uma vez ou adicione um por um.',
    route: 'organizacao',
    targetSelector: '[data-tour="import-sheet"]',
    fallbackSelector: '[data-nav="organizacao"]',
    position: 'bottom',
    interactive: true,
    nextId: 'g-add-import',
    nextLabel: '📄 Planilha',
    altId: 'g-add-manual',
    altLabel: '➕ 1 a 1',
    autoAdvance: (ctx) => {
      if (ctx.hasEnoughMembers) return { advance: true, nextId: 'g-enough' };
      if (ctx.importModalOpen) return { advance: true, nextId: 'g-add-import' };
      if (ctx.memberModalOpen) return { advance: true, nextId: 'g-add-manual' };
      return { advance: false };
    },
    guard: () => null,
  },

  'g-add-import': {
    id: 'g-add-import',
    metaLabel: 'Planilha',
    title: (ctx) =>
      ctx.importModalOpen ? 'Envie sua planilha' : 'Clique em "Importar Planilha"',
    text: (ctx) =>
      ctx.importModalOpen
        ? `Baixe o modelo ou suba seu arquivo com pelo menos **${ctx.missingMembers}** ${ctx.missingMembers === 1 ? 'pessoa' : 'pessoas'}.`
        : `Clique no botão destacado para importar sua equipe.`,
    route: 'organizacao',
    targetSelector: (ctx) =>
      ctx.importModalOpen ? '[data-tour="import-modal-box"]' : '[data-tour="import-sheet"]',
    fallbackSelector: '[data-nav="organizacao"]',
    position: 'bottom',
    interactive: true,
    waitForAction: true,
    altId: (ctx) => (ctx.importModalOpen ? undefined : 'g-add-manual'),
    altLabel: (ctx) => (ctx.importModalOpen ? undefined : 'Ir 1 a 1'),
    nextId: 'g-enough',
    autoAdvance: (ctx) => {
      if (ctx.hasEnoughMembers && !ctx.importModalOpen) {
        return { advance: true, nextId: 'g-enough' };
      }
      return { advance: false };
    },
    guard: (ctx) =>
      ctx.hasEnoughMembers
        ? null
        : `Faltam ${ctx.missingMembers} ${ctx.missingMembers === 1 ? 'pessoa' : 'pessoas'}.`,
  },

  'g-add-manual': {
    id: 'g-add-manual',
    metaLabel: 'Cadastro',
    title: (ctx) =>
      ctx.memberModalOpen
        ? `Preencha e salve (faltam ${ctx.missingMembers})`
        : ctx.memberCount === 0
          ? 'Cadastre a 1ª pessoa'
          : `Faltam ${ctx.missingMembers} ${ctx.missingMembers === 1 ? 'pessoa' : 'pessoas'}`,
    text: (ctx) =>
      ctx.memberModalOpen
        ? 'Preencha os dados, avance e salve. Eu atualizo a contagem aqui!'
        : ctx.memberCount === 0
          ? 'Clique em **Adicionar Colaborador** para começar.'
          : `Boa! Clique em **Adicionar Colaborador** novamente até completar ${MIN_MEMBERS_PER_SECTOR}.`,
    route: 'organizacao',
    targetSelector: (ctx) =>
      ctx.memberModalOpen ? '[data-tour="member-modal-box"]' : '[data-tour="add-member"]',
    fallbackSelector: '[data-nav="organizacao"]',
    position: 'bottom',
    interactive: true,
    waitForAction: true,
    altId: (ctx) => (ctx.memberModalOpen ? undefined : 'g-add-import'),
    altLabel: (ctx) => (ctx.memberModalOpen ? undefined : 'Usar planilha'),
    nextId: 'g-enough',
    autoAdvance: (ctx) => {
      if (ctx.hasEnoughMembers && !ctx.memberModalOpen) {
        return { advance: true, nextId: 'g-enough' };
      }
      return { advance: false };
    },
    guard: (ctx) =>
      ctx.hasEnoughMembers
        ? null
        : `Faltam ${ctx.missingMembers} ${ctx.missingMembers === 1 ? 'pessoa' : 'pessoas'}.`,
  },

  'g-enough': {
    id: 'g-enough',
    metaLabel: 'Equipe OK',
    title: (ctx) => `Equipe completa (${ctx.memberCount}) ✅`,
    text: 'Sigilo garantido! Agora vamos criar sua primeira pesquisa.',
    route: 'pesquisas',
    position: 'center',
    nextId: 'g-survey-btn',
    nextLabel: 'Criar pesquisa →',
    guard: () => null,
  },

  'g-survey-btn': {
    id: 'g-survey-btn',
    metaLabel: 'Coleta',
    title: 'Clique em "Nova Pesquisa"',
    text: 'Clique no botão destacado para abrir o assistente.',
    route: 'pesquisas',
    targetSelector: '[data-tour="new-survey"]',
    fallbackSelector: '[data-nav="pesquisas"]',
    position: 'bottom',
    interactive: true,
    waitForAction: true,
    nextId: 'g-modal-s1',
    autoAdvance: (ctx) => ({
      advance: ctx.surveyModalOpen,
      nextId: 'g-modal-s1',
    }),
    guard: () => null,
  },

  'g-modal-s1': {
    id: 'g-modal-s1',
    metaLabel: 'Etapa 1/3',
    title: 'Nomeie o ciclo',
    text: 'Escolha uma sugestão ou dê um título e clique em **Continuar**.',
    route: 'pesquisas',
    targetSelector: '[data-tour="survey-modal-box"]',
    position: 'right',
    interactive: true,
    waitForAction: true,
    nextId: 'g-modal-s2',
    autoAdvance: (ctx) => {
      if (!ctx.surveyModalOpen) return { advance: true, nextId: 'g-survey-btn' };
      return { advance: ctx.surveyStep2Visible, nextId: 'g-modal-s2' };
    },
    guard: () => null,
  },

  'g-modal-s2': {
    id: 'g-modal-s2',
    metaLabel: 'Etapa 2/3',
    title: 'Escolha os setores',
    text: 'O HSE-IT já está marcado. Selecione os setores e clique em **Continuar**.',
    route: 'pesquisas',
    targetSelector: '[data-tour="survey-modal-box"]',
    position: 'right',
    interactive: true,
    waitForAction: true,
    nextId: 'g-modal-s3',
    autoAdvance: (ctx) => {
      if (!ctx.surveyModalOpen) return { advance: true, nextId: 'g-survey-btn' };
      return { advance: ctx.surveyStep3Visible, nextId: 'g-modal-s3' };
    },
    guard: () => null,
  },

  'g-modal-s3': {
    id: 'g-modal-s3',
    metaLabel: 'Etapa 3/3',
    title: 'Prazo & Lançamento',
    text: 'Defina a duração e clique em **Iniciar Coleta**.',
    route: 'pesquisas',
    targetSelector: '[data-tour="survey-modal-box"]',
    position: 'right',
    interactive: true,
    waitForAction: true,
    nextId: 'g-done',
    autoAdvance: (ctx) => ({
      advance: !ctx.surveyModalOpen && ctx.activeSurveyCount > 0,
      nextId: 'g-done',
    }),
    guard: () => null,
  },

  'g-done': {
    id: 'g-done',
    metaLabel: 'Pronto!',
    title: 'Primeira coleta no ar! 🎉',
    text: 'Copie o link ou exporte os convites CSV para a equipe responder.',
    route: 'pesquisas',
    targetSelector: '[data-tour="survey-actions-area"]',
    fallbackSelector: '[data-tour="new-survey"]',
    position: 'bottom',
    interactive: true,
    nextLabel: 'Concluir 🚀',
    guard: () => null,
  },
};

const GUIDED_ORDER: GuidedStepId[] = [
  'g-check',
  'g-need-team',
  'g-add-import',
  'g-enough',
  'g-survey-btn',
  'g-modal-s1',
  'g-modal-s2',
  'g-modal-s3',
  'g-done',
];

const TOUR_KEY = 'equilibra_tour_done';
const CHAT_OPEN_KEY = 'equilibra_chat_ever_opened';

interface FaqItem {
  label: string;
  question: string;
  triggersTour?: boolean;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    label: 'Como fazer o tutorial?',
    question: 'Quero fazer o tutorial da plataforma',
    triggersTour: true,
  },
  {
    label: 'O que é a NR-1?',
    question: 'O que a NR-1 exige sobre riscos psicossociais?',
  },
  {
    label: 'Como funciona o HSE-IT?',
    question: 'Como funciona a pesquisa HSE-IT e o mínimo de 5 respostas?',
  },
  {
    label: 'Como criar um plano 5W2H?',
    question: 'Como criar um plano de ação 5W2H na plataforma?',
  },
];

function isTutorialRequest(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(tutorial|tour guiado|refazer o? ?tour|iniciar o? ?tour|fazer o? ?tour)\b/.test(normalized);
}

// ── Helpers ────────────────────────────────────────────────────────────────
function resolve<T>(val: T | ((ctx: StepContext) => T), ctx: StepContext): T {
  return typeof val === 'function' ? (val as (ctx: StepContext) => T)(ctx) : val;
}

interface TextSegment {
  text: string;
  bold: boolean;
}

function parseSegments(raw: string): { segments: TextSegment[]; totalChars: number } {
  const parts = raw.split(/\*\*(.*?)\*\*/g);
  const segments: TextSegment[] = [];
  let totalChars = 0;
  parts.forEach((p, idx) => {
    if (!p) return;
    segments.push({ text: p, bold: idx % 2 === 1 });
    totalChars += p.length;
  });
  return { segments, totalChars };
}

function renderTypedSegments(segments: TextSegment[], visibleChars: number): React.ReactNode[] {
  let remaining = visibleChars;
  const out: React.ReactNode[] = [];
  segments.forEach((seg, i) => {
    if (remaining <= 0) return;
    const slice = seg.text.slice(0, remaining);
    remaining -= slice.length;
    out.push(seg.bold ? <strong key={i}>{slice}</strong> : <React.Fragment key={i}>{slice}</React.Fragment>);
  });
  return out;
}

function renderInlineMessage(text: string, keyPrefix: string): React.ReactNode[] {
  return parseSegments(text).segments.map((segment, index) => (
    segment.bold
      ? <strong key={`${keyPrefix}-${index}`}>{segment.text}</strong>
      : <React.Fragment key={`${keyPrefix}-${index}`}>{segment.text}</React.Fragment>
  ));
}

function renderChatMessage(content: string): React.ReactNode {
  const blocks = content.trim().split(/\n\s*\n/).filter(Boolean);
  return blocks.map((block, blockIndex) => {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) return null;
    const heading = lines.length === 1 ? lines[0].match(/^#{1,3}\s+(.+)$/) : null;
    if (heading) return <strong className="equi-message-heading" key={`block-${blockIndex}`}>{renderInlineMessage(heading[1], `heading-${blockIndex}`)}</strong>;
    if (lines.every((line) => /^[-*]\s+/.test(line))) {
      return <ul className="equi-message-list" key={`block-${blockIndex}`}>{lines.map((line, index) => <li key={`item-${index}`}>{renderInlineMessage(line.replace(/^[-*]\s+/, ''), `list-${blockIndex}-${index}`)}</li>)}</ul>;
    }
    if (lines.every((line) => /^\d+[.)]\s+/.test(line))) {
      return <ol className="equi-message-list" key={`block-${blockIndex}`}>{lines.map((line, index) => <li key={`item-${index}`}>{renderInlineMessage(line.replace(/^\d+[.)]\s+/, ''), `ordered-${blockIndex}-${index}`)}</li>)}</ol>;
    }
    return <p className="equi-message-paragraph" key={`block-${blockIndex}`}>{lines.map((line, index) => <React.Fragment key={`line-${index}`}>{index > 0 && <br />}{renderInlineMessage(line, `paragraph-${blockIndex}-${index}`)}</React.Fragment>)}</p>;
  });
}

// ── Componente principal ───────────────────────────────────────────────────
export const AIPet: React.FC<AIPetProps> = ({ currentRoute, userId, companyName, onNavigate }) => {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  // Estado do tour
  const [tourActive, setTourActive] = useState(false);
  const [tourPhase, setTourPhase] = useState<'overview' | 'guided'>('overview');
  const [overviewStep, setOverviewStep] = useState(0);
  const [guidedStepId, setGuidedStepId] = useState<GuidedStepId>('g-check');
  const [guardMsg, setGuardMsg] = useState<string | null>(null);
  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null);
  const [modalKey, setModalKey] = useState('');

  // Efeito máquina de escrever
  const [typedCount, setTypedCount] = useState(0);

  // Dados em tempo real durante o tour
  const readiness = useTourReadiness(tourActive);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const prevModalRef = useRef<{ member: boolean; import_: boolean; survey: boolean }>({
    member: false,
    import_: false,
    survey: false,
  });

  const currentOverviewStep = OVERVIEW_STEPS[overviewStep];
  const currentGuidedStep = GUIDED_STEPS[guidedStepId];
  const isOverview = tourPhase === 'overview';
  const userTourKey = `${TOUR_KEY}:${userId}`;

  const stepCtx = useCallback(
    (): StepContext => ({
      memberCount: readiness.memberCount,
      sectorCount: readiness.sectorCount,
      hasEnoughMembers: readiness.hasEnoughMembers,
      missingMembers: readiness.missingMembers,
      activeSurveyCount: readiness.activeSurveyCount,
      memberModalOpen: Boolean(document.querySelector('[data-tour="member-modal-box"]')),
      importModalOpen: Boolean(document.querySelector('[data-tour="import-modal-box"]')),
      surveyModalOpen: Boolean(document.querySelector('[data-tour="survey-modal-box"]')),
      surveyStep2Visible: Boolean(document.querySelector('[data-tour="survey-step-2"]')),
      surveyStep3Visible: Boolean(document.querySelector('[data-tour="survey-step-3"]')),
    }),
    [readiness],
  );

  // Texto atual resolvido para efeito máquina de escrever
  const activeRawText = useMemo(() => {
    if (!tourActive) return '';
    const step = isOverview ? currentOverviewStep : currentGuidedStep;
    if (!step) return '';
    return resolve(step.text, stepCtx());
  }, [tourActive, isOverview, currentOverviewStep, currentGuidedStep, stepCtx]);

  const parsedText = useMemo(() => parseSegments(activeRawText), [activeRawText]);
  const isTyping = tourActive && typedCount < parsedText.totalChars;

  useEffect(() => {
    if (!tourActive) {
      setTypedCount(0);
      return;
    }
    setTypedCount(0);
  }, [tourActive, activeRawText]);

  useEffect(() => {
    if (!tourActive || typedCount >= parsedText.totalChars) return;
    const timer = setTimeout(() => {
      setTypedCount((c) => Math.min(c + 1, parsedText.totalChars));
    }, 16);
    return () => clearTimeout(timer);
  }, [tourActive, typedCount, parsedText.totalChars]);

  // ── Inicializa automaticamente para novos usuários ──────────────────────
  useEffect(() => {
    const tourDone = localStorage.getItem(userTourKey);
    setTourActive(false);
    setTourPhase('overview');
    setOverviewStep(0);
    if (!tourDone) {
      const timer = setTimeout(() => {
        // Registra no início, para que fechar/interromper o tour não o repita no próximo acesso.
        if (localStorage.getItem(userTourKey)) return;
        localStorage.setItem(userTourKey, 'true');
        setTourActive(true);
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [userTourKey]);

  // ── Encontra elemento alvo ──────────────────────────────────────────────
  const findTarget = useCallback((sel?: string, fallback?: string): Element | null => {
    if (sel) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    if (fallback) return document.querySelector(fallback);
    return null;
  }, []);

  // ── Mede alvo + navega até a rota ───────────────────────────────────────
  const measureStep = useCallback(() => {
    const step = isOverview ? currentOverviewStep : currentGuidedStep;
    if (!step) return;

    if (step.route && step.route !== currentRoute && onNavigate) {
      onNavigate(step.route);
    }

    const ctx = stepCtx();
    const sel = isOverview
      ? (step as TourStep).targetSelector
      : resolve((step as GuidedStep).targetSelector, ctx);

    const doMeasure = () => {
      const el = findTarget(sel, step.fallbackSelector);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        setHighlightRect(el.getBoundingClientRect());
      } else {
        setHighlightRect(null);
      }
    };

    doMeasure();
    const t1 = setTimeout(doMeasure, 100);
    const t2 = setTimeout(doMeasure, 320);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isOverview, currentOverviewStep, currentGuidedStep, currentRoute, onNavigate, findTarget, stepCtx]);

  useEffect(() => {
    if (!tourActive) {
      setHighlightRect(null);
      return;
    }
    return measureStep();
  }, [tourActive, tourPhase, overviewStep, guidedStepId, currentRoute, modalKey, measureStep]);

  // Atualiza rect no resize/scroll
  useEffect(() => {
    if (!tourActive) return;
    const update = () => {
      const step = isOverview ? currentOverviewStep : currentGuidedStep;
      const ctx = stepCtx();
      const sel = isOverview
        ? (step as TourStep)?.targetSelector
        : resolve((step as GuidedStep)?.targetSelector, ctx);
      const el = findTarget(sel, step?.fallbackSelector);
      if (el) setHighlightRect(el.getBoundingClientRect());
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [tourActive, isOverview, currentOverviewStep, currentGuidedStep, findTarget, stepCtx]);

  // ── Observer: detecta modais abrindo/fechando + auto-avanço ─────────────
  useEffect(() => {
    if (!tourActive || isOverview) return;

    const check = () => {
      const ctx = stepCtx();
      const nextModalKey = `${ctx.memberModalOpen}-${ctx.importModalOpen}-${ctx.surveyModalOpen}`;
      setModalKey((prev) => (prev !== nextModalKey ? nextModalKey : prev));

      const prev = prevModalRef.current;
      if (
        (prev.member && !ctx.memberModalOpen) ||
        (prev.import_ && !ctx.importModalOpen) ||
        (prev.survey && !ctx.surveyModalOpen)
      ) {
        readiness.refresh();
      }
      prevModalRef.current = {
        member: ctx.memberModalOpen,
        import_: ctx.importModalOpen,
        survey: ctx.surveyModalOpen,
      };

      const step = currentGuidedStep;
      if (step?.autoAdvance) {
        const result = step.autoAdvance(ctx);
        if (result.advance) {
          const nextId = result.nextId ?? step.nextId;
          if (nextId) {
            setGuidedStepId(nextId);
            setGuardMsg(null);
          }
        }
      }
    };

    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const poll = setInterval(check, 300);

    return () => {
      observer.disconnect();
      clearInterval(poll);
    };
  }, [tourActive, isOverview, guidedStepId, currentGuidedStep, stepCtx, readiness]);

  // ── Scroll chat ────────────────────────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // ── Chat: boas-vindas ──────────────────────────────────────────────────
  const handleOpenChat = useCallback(() => {
    setIsChatOpen(true);
    setHasUnread(false);
    if (!localStorage.getItem(CHAT_OPEN_KEY) && messages.length === 0) {
      localStorage.setItem(CHAT_OPEN_KEY, 'true');
      setMessages([
        {
          role: 'assistant',
          content:
            'Oi. O que você está tentando resolver na plataforma?',
        },
      ]);
    }
    setTimeout(() => textareaRef.current?.focus(), 100);
  }, [messages.length]);

  // ── Chat: enviar ───────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (rawText: string, forceTour = false) => {
      const text = rawText.trim();
      if (!text || isLoading) return;

      const newMessages: Message[] = [...messages, { role: 'user', content: text }];

      if (forceTour || isTutorialRequest(text)) {
        const hasDoneTourBefore = Boolean(localStorage.getItem(userTourKey));
        // Pedido explícito também conta como primeira exibição e cancela a abertura automática pendente.
        localStorage.setItem(userTourKey, 'true');
        setMessages([
          ...newMessages,
          {
            role: 'assistant',
            content: hasDoneTourBefore
              ? 'Vou iniciar o tutorial da plataforma agora.'
              : 'O tutorial inicial vai começar agora.',
          },
        ]);
        setInputValue('');
        setTimeout(() => {
          setIsChatOpen(false);
          readiness.refresh();
          setTourPhase('overview');
          setOverviewStep(0);
          setGuidedStepId('g-check');
          setGuardMsg(null);
          setTourActive(true);
        }, 450);
        return;
      }

      setMessages(newMessages);
      setInputValue('');
      setIsLoading(true);
      setIsSpeaking(false);
      const typingStartedAt = performance.now();
      try {
        const response = await post<{ reply: string }>('/assistant/chat', {
          messages: newMessages,
          context: { route: currentRoute, companyName: companyName || '' },
        });
        const reply = response?.reply || 'Desculpe, não consegui gerar uma resposta agora.';
        const targetTypingTime = Math.min(1800, Math.max(650, reply.length * 9));
        const remainingTypingTime = targetTypingTime - (performance.now() - typingStartedAt);
        if (remainingTypingTime > 0) await new Promise((resolve) => window.setTimeout(resolve, remainingTypingTime));
        setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
        setIsSpeaking(true);
        setTimeout(() => setIsSpeaking(false), 1500);
      } catch (err) {
        console.error('[Equi] Chat error:', err);
        const message =
          err instanceof ApiError && err.status === 503
            ? err.message
            : 'Não consegui responder agora. Tente novamente em instantes.';
        setMessages((prev) => [...prev, { role: 'assistant', content: message }]);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, messages, currentRoute, companyName, readiness, userTourKey],
  );

  const handleSend = useCallback(() => {
    void sendMessage(inputValue);
  }, [sendMessage, inputValue]);

  const handleFaqClick = useCallback(
    (faq: FaqItem) => {
      void sendMessage(faq.question, Boolean(faq.triggersTour));
    },
    [sendMessage],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  // ── Tour: ações ────────────────────────────────────────────────────────
  const handleTourSkip = useCallback(() => {
    localStorage.setItem(userTourKey, 'true');
    setTourActive(false);
    setTourPhase('overview');
    setOverviewStep(0);
    setGuidedStepId('g-check');
    setGuardMsg(null);
  }, [userTourKey]);

  const handleOverviewNext = useCallback(() => {
    if (overviewStep < OVERVIEW_STEPS.length - 1) {
      setOverviewStep((s) => s + 1);
    } else {
      localStorage.setItem(userTourKey, 'true');
      setTourActive(false);
    }
  }, [overviewStep, userTourKey]);

  const handleOverviewPrev = useCallback(() => {
    setOverviewStep((s) => Math.max(0, s - 1));
  }, []);

  const handleStartGuided = useCallback(() => {
    readiness.refresh();
    setTourPhase('guided');
    setGuidedStepId('g-check');
    setGuardMsg(null);
  }, [readiness]);

  const handleGuidedNext = useCallback(
    (overrideNextId?: GuidedStepId) => {
      const step = currentGuidedStep;
      const ctx = stepCtx();

      if (step.guard) {
        const msg = step.guard(ctx);
        if (msg) {
          setGuardMsg(msg);
          return;
        }
      }
      setGuardMsg(null);

      if (step.id === 'g-done') {
        localStorage.setItem(userTourKey, 'true');
        setTourActive(false);
        setTourPhase('overview');
        setGuidedStepId('g-check');
        setTimeout(() => setHasUnread(true), 500);
        return;
      }

      if (step.id === 'g-check' && ctx.hasEnoughMembers) {
        setGuidedStepId('g-enough');
        return;
      }

      const nextId = overrideNextId ?? step.nextId;
      if (nextId) setGuidedStepId(nextId);
    },
    [currentGuidedStep, stepCtx, userTourKey],
  );

  const handleGuidedAlt = useCallback(() => {
    const ctx = stepCtx();
    const targetAlt = resolve(currentGuidedStep.altId, ctx);
    if (targetAlt) {
      setGuardMsg(null);
      setGuidedStepId(targetAlt);
    }
  }, [currentGuidedStep, stepCtx]);

  // ── Posicionamento estratégico do balão (nunca cobre o alvo/modal) ──────
  const getTourBubbleStyle = (): React.CSSProperties => {
    const step = isOverview ? currentOverviewStep : currentGuidedStep;
    const bubbleW = 320;
    const bubbleH = bubbleRef.current?.offsetHeight || 210;
    const margin = 16;
    const gap = 14;

    if (step?.position === 'center' || !highlightRect) {
      return {
        top: Math.max(margin, Math.round((window.innerHeight - bubbleH) / 2)),
        left: Math.max(margin, Math.round((window.innerWidth - bubbleW) / 2)),
      };
    }

    const r = highlightRect;
    const isLargeModal = r.width > 380 && r.height > 280;
    const clampTop = (t: number) => Math.min(Math.max(t, margin), window.innerHeight - bubbleH - margin);
    const clampLeft = (l: number) => Math.min(Math.max(l, margin), window.innerWidth - bubbleW - margin);
    const centerX = clampLeft(r.left + r.width / 2 - bubbleW / 2);

    const canRight = r.right + gap + bubbleW <= window.innerWidth - margin;
    const canLeft = r.left - gap - bubbleW >= margin;
    const canBottom = r.bottom + gap + bubbleH <= window.innerHeight - margin;
    const canTop = r.top - gap - bubbleH >= margin;

    if (isLargeModal) {
      if (canRight) return { top: clampTop(r.top), left: r.right + gap };
      if (canLeft) return { top: clampTop(r.top), left: r.left - bubbleW - gap };
      return { top: margin, left: window.innerWidth - bubbleW - margin };
    }

    if (step?.position === 'bottom' && canBottom) return { top: r.bottom + gap, left: centerX };
    if (step?.position === 'right' && canRight) return { top: clampTop(r.top), left: r.right + gap };
    if (canRight) return { top: clampTop(r.top), left: r.right + gap };
    if (canLeft) return { top: clampTop(r.top), left: r.left - bubbleW - gap };
    if (canBottom) return { top: r.bottom + gap, left: centerX };
    if (canTop) return { top: r.top - bubbleH - gap, left: centerX };

    return { top: margin, left: window.innerWidth - bubbleW - margin };
  };

  // ── Progress guiado ────────────────────────────────────────────────────
  const guidedProgress = (() => {
    const idx = GUIDED_ORDER.indexOf(guidedStepId);
    const effective = idx < 0 ? GUIDED_ORDER.indexOf('g-add-import') : idx;
    return { current: effective + 1, total: GUIDED_ORDER.length };
  })();

  // ── Render: Tour Overlay ───────────────────────────────────────────────
  const renderTour = () => {
    if (!tourActive) return null;

    const step = isOverview ? currentOverviewStep : currentGuidedStep;
    if (!step) return null;

    const pad = 6;
    const hr = highlightRect;
    const ctx = stepCtx();

    const holeTop = hr ? Math.max(0, hr.top - pad) : 0;
    const holeLeft = hr ? Math.max(0, hr.left - pad) : 0;
    const holeBottom = hr ? Math.min(window.innerHeight, hr.bottom + pad) : 0;
    const holeRight = hr ? Math.min(window.innerWidth, hr.right + pad) : 0;
    const holeW = Math.max(0, holeRight - holeLeft);
    const holeH = Math.max(0, holeBottom - holeTop);

    const hasSpotlight = Boolean(hr && step.position !== 'center');

    const title = resolve(step.title, ctx);
    const metaLabel = isOverview
      ? `${(step as TourStep).metaLabel || 'Tour'} · ${overviewStep + 1}/${OVERVIEW_STEPS.length}`
      : `${(step as GuidedStep).metaLabel} · ${guidedProgress.current}/${guidedProgress.total}`;
    const progressPct = isOverview
      ? ((overviewStep + 1) / OVERVIEW_STEPS.length) * 100
      : (guidedProgress.current / guidedProgress.total) * 100;

    const isInvite = isOverview && (step as TourStep).isInvite;
    const gStep = !isOverview ? (step as GuidedStep) : null;
    const waitForAction = gStep ? resolve(gStep.waitForAction ?? false, ctx) : false;
    const nextLabel = gStep
      ? resolve(gStep.nextLabel ?? 'Próximo →', ctx)
      : overviewStep === OVERVIEW_STEPS.length - 1
        ? 'Concluir →'
        : 'Próximo →';
    const altId = gStep ? resolve(gStep.altId, ctx) : undefined;
    const altLabel = gStep ? resolve(gStep.altLabel, ctx) : undefined;

    return (
      <div className="equi-tour-overlay" role="dialog" aria-modal="true" aria-label="Tour guiado do Equilibra">
        {/* Bloqueio de fundo — NUNCA fecha ao clicar fora */}
        {hasSpotlight ? (
          <>
            <div className="equi-spotlight-mask" style={{ top: 0, left: 0, right: 0, height: holeTop }} />
            <div className="equi-spotlight-mask" style={{ top: holeBottom, left: 0, right: 0, bottom: 0 }} />
            <div className="equi-spotlight-mask" style={{ top: holeTop, left: 0, width: holeLeft, height: holeH }} />
            <div className="equi-spotlight-mask" style={{ top: holeTop, left: holeRight, right: 0, height: holeH }} />
            {isOverview && (
              <div
                className="equi-overview-hole-shield"
                style={{ top: holeTop, left: holeLeft, width: holeW, height: holeH }}
              />
            )}
          </>
        ) : (
          <div className="equi-tour-backdrop" />
        )}

        {/* Anel sutil sobre o alvo */}
        {hasSpotlight && (
          <div
            className="equi-highlight-ring"
            style={{ top: holeTop, left: holeLeft, width: holeW, height: holeH }}
          />
        )}

        {/* Balão limpo do Equi */}
        <div ref={bubbleRef} className="equi-tour-bubble" style={getTourBubbleStyle()}>
          <div className="equi-tour-progress">
            <div className="equi-tour-progress-bar" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="equi-tour-topbar">
            <div
              className={`equi-tour-avatar ${isTyping ? 'equi-tour-avatar--typing' : ''}`}
              aria-hidden="true"
            >
              <img className="equi-ai-mark" src="/equi-ai-icon.svg" alt="" />
            </div>
            <div className="equi-tour-meta">
              <div className="equi-tour-meta-label">{metaLabel}</div>
            </div>
            <button
              type="button"
              className="equi-tour-skip"
              onClick={handleTourSkip}
              title="Pular tutorial"
            >
              Pular
            </button>
          </div>

          <div className="equi-tour-body">
            <h3 className="equi-tour-title">{title}</h3>
            <p
              className="equi-tour-text"
              onClick={() => isTyping && setTypedCount(parsedText.totalChars)}
            >
              {renderTypedSegments(parsedText.segments, typedCount)}
              {isTyping && <span className="equi-type-cursor" aria-hidden="true" />}
            </p>

            {/* Contador de membros em tempo real (fase guiada) */}
            {!isOverview &&
              ['g-check', 'g-need-team', 'g-add-import', 'g-add-manual', 'g-enough'].includes(guidedStepId) && (
                <div className={`equi-tour-member-counter ${readiness.hasEnoughMembers ? 'is-ok' : ''}`}>
                  <i
                    className={`fa-solid ${readiness.hasEnoughMembers ? 'fa-circle-check' : 'fa-users'}`}
                    aria-hidden="true"
                  />
                  <span>
                    {readiness.hasEnoughMembers ? (
                      <>
                        <strong>{readiness.memberCount} colaboradores</strong> · Quórum OK
                      </>
                    ) : (
                      <>
                        {readiness.memberCount}/{MIN_MEMBERS_PER_SECTOR} ·{' '}
                        <strong>
                          {readiness.missingMembers === 1
                            ? 'falta 1 pessoa'
                            : `faltam ${readiness.missingMembers} pessoas`}
                        </strong>
                      </>
                    )}
                  </span>
                  {readiness.isLoading && (
                    <span className="equi-tour-counter-spin" aria-label="Atualizando…">
                      <i className="fa-solid fa-rotate fa-spin" aria-hidden="true" />
                    </span>
                  )}
                </div>
              )}

            {/* Alerta de guard */}
            {guardMsg && (
              <div className="equi-tour-guard-alert" role="alert">
                <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
                <span>{guardMsg}</span>
              </div>
            )}

            {/* Rodapé / Ações */}
            {isInvite ? (
              <div className="equi-tour-invite-actions">
                <button type="button" className="equi-tour-invite-cta" onClick={handleStartGuided}>
                  <span>Sim, me ensinar agora 🚀</span>
                </button>
                <div className="equi-tour-invite-secondary">
                  <button type="button" className="equi-tour-prev" onClick={handleOverviewPrev}>
                    ← Anterior
                  </button>
                  <button type="button" className="equi-tour-prev" onClick={handleTourSkip}>
                    Agora não
                  </button>
                </div>
              </div>
            ) : isOverview ? (
              <div className="equi-tour-footer">
                {overviewStep > 0 && (
                  <button type="button" className="equi-tour-prev" onClick={handleOverviewPrev}>
                    ← Anterior
                  </button>
                )}
                <button type="button" className="equi-tour-next" onClick={handleOverviewNext}>
                  {nextLabel}
                </button>
              </div>
            ) : (
              <div className="equi-tour-footer">
                {altId && altLabel && (
                  <button type="button" className="equi-tour-prev" onClick={handleGuidedAlt}>
                    {altLabel}
                  </button>
                )}

                {waitForAction ? (
                  <span className="equi-tour-wait-pill">
                    <i className="fa-solid fa-hand-pointer" aria-hidden="true" />
                    Aguardando ação
                  </span>
                ) : (
                  <button type="button" className="equi-tour-next" onClick={() => handleGuidedNext()}>
                    {nextLabel}
                  </button>
                )}
              </div>
            )}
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
        <div className="equi-panel-header">
          <div className="equi-panel-avatar" aria-hidden="true"><img className="equi-ai-mark" src="/equi-ai-icon.svg" alt="" /></div>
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

        <div className="equi-messages" role="log" aria-live="polite" aria-label="Conversa com Equi">
          {messages.map((msg, i) => (
            <div key={i} className={`equi-msg equi-msg--${msg.role}`}>
              {msg.role === 'assistant' && <div className="equi-msg-icon" aria-hidden="true"><img className="equi-ai-mark" src="/equi-ai-icon.svg" alt="" /></div>}
              <div className="equi-bubble">{msg.role === 'assistant' ? renderChatMessage(msg.content) : msg.content}</div>
            </div>
          ))}
          {messages.length <= 1 && !isLoading && (
            <div className="equi-faq" aria-label="Perguntas frequentes">
              <span className="equi-faq-title">Perguntas frequentes</span>
              <div className="equi-faq-list">
                {FAQ_ITEMS.map((faq) => (
                  <button
                    key={faq.label}
                    type="button"
                    className="equi-faq-chip"
                    onClick={() => handleFaqClick(faq)}
                  >
                    {faq.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {isLoading && (
            <div className="equi-msg equi-msg--assistant">
              <div className="equi-msg-icon" aria-hidden="true"><img className="equi-ai-mark" src="/equi-ai-icon.svg" alt="" /></div>
              <div className="equi-bubble equi-typing" role="status" aria-label="Equi está digitando">
                <div className="equi-dot" />
                <div className="equi-dot" />
                <div className="equi-dot" />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="equi-input-area">
          <textarea
            ref={textareaRef}
            className="equi-textarea"
            placeholder="Pergunte sobre NR-1, HSE-IT, riscos…"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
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
        <button
          type="button"
          className="equi-trigger"
          onClick={isChatOpen ? () => setIsChatOpen(false) : handleOpenChat}
          aria-label={isChatOpen ? 'Fechar assistente Equi' : 'Abrir assistente Equi'}
          aria-expanded={isChatOpen}
          title="Equi — Assistente NR-1"
        >
          <div className={`equi-avatar ${isSpeaking ? 'equi-avatar--speaking' : ''}`}><img className="equi-ai-mark" src="/equi-ai-icon.svg" alt="" /></div>
          {hasUnread && !isChatOpen && (
            <div className="equi-badge" aria-label="Nova mensagem">
              1
            </div>
          )}
        </button>
      </div>
    </>
  );
};
