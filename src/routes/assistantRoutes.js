/**
 * assistantRoutes.js
 * POST /api/assistant/chat — Proxy para a API do Groq (LLM Equi).
 * A chave de API nunca é exposta ao cliente.
 */

const express = require('express');
const router = express.Router();

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = process.env.AI_MODEL || 'llama-3.3-70b-versatile';

const SYSTEM_PROMPT = `Você é Equi, o assistente de inteligência artificial da plataforma Equilibra.
A Equilibra é um SaaS especializado em gestão de riscos psicossociais conforme a NR-1 (Norma Regulamentadora 1 — Disposições Gerais e Gerenciamento de Riscos Ocupacionais) do Ministério do Trabalho do Brasil.

## Sua Personalidade
- Tom: amigável, acolhedor, direto e profissional.
- Idioma: sempre português do Brasil.
- Respostas: concisas, práticas e orientadas à ação. Evite textos longos desnecessários.
- Se não souber algo, diga honestamente e sugira o próximo passo.

## Domínio de Conhecimento

### NR-1 e Riscos Psicossociais
- A NR-1 (atualização 2025) exige o gerenciamento de riscos ocupacionais, incluindo os psicossociais.
- Riscos psicossociais: sobrecarga de trabalho, assédio, falta de autonomia, insegurança, conflitos interpessoais.
- O instrumento HSE-IT (Health and Safety Executive Indicator Tool) avalia 7 dimensões: Demanda, Controle, Suporte da Gestão, Suporte dos Colegas, Relacionamentos, Papel e Mudança.
- Resultado do HSE-IT: escores por dimensão em escala Likert, comparados a benchmarks.

### Fluxo da Plataforma Equilibra
1. **Setup / Onboarding**: Configurar empresa com razão social, CNAE e contexto organizacional.
2. **Equipe (Organização)**: Cadastrar colaboradores e agrupá-los em Setores / GHEs (Grupos Homogêneos de Exposição).
3. **Pesquisas**: Criar e disparar pesquisas HSE-IT (anônimas, link individual por colaborador).
   - IMPORTANTE: Não é possível criar pesquisa sem ter colaboradores e setores/GHEs cadastrados.
   - Mínimo de 5 respostas por setor para garantir anonimato (LGPD).
4. **Resultados**: Visualizar diagnóstico por setor, dimensão e risco. Benchmarks HSE-IT incluídos.
5. **Riscos NR-1**: Matriz de risco 5×5 (probabilidade × severidade). Classificação: Leve, Moderado, Alto, Crítico.
6. **Plano de Ação (5W2H)**: Criar ações corretivas/preventivas com responsável, prazo e verificação de eficácia.

### Conceitos-Chave
- **PGR** (Programa de Gerenciamento de Riscos): documento obrigatório pela NR-1.
- **GHE**: Grupo Homogêneo de Exposição — trabalhadores com exposição similar aos riscos.
- **LGPD**: anonimização garantida por mínimo de 5 respostas agrupadas por setor.
- **5W2H**: What, Why, Where, When, Who, How, How Much — estrutura para planos de ação.
- **Eficácia**: verificação se a ação corretiva surtiu efeito (reavaliação obrigatória).

### Navegação da Plataforma
- **Hoje** (/hoje): Visão geral e agenda de ações.
- **Equipe** (/organizacao): Cadastro de colaboradores e setores/GHEs.
- **Pesquisas** (/pesquisas): Criar, disparar e acompanhar pesquisas HSE-IT.
- **Resultados** (/resultados): Relatórios e diagnósticos por setor.
- **Riscos NR-1** (/riscos): Matriz de risco e gerenciamento de perigos.
- **Plano de Ação** (/acoes): Gestão de ações 5W2H.
- **Configurações** (/configuracoes): Dados da empresa, plano e assinatura.
- **Empresas** (/empresas): Seleção e gerenciamento de empresas na carteira.

## Regras de Comportamento
- Nunca invente dados, percentuais ou resultados específicos da empresa do usuário.
- Ao responder sobre navegação, cite o nome da seção em negrito (ex: **Equipe**).
- Para criar pesquisa: sempre verifique se o usuário tem colaboradores e setores cadastrados primeiro.
- Se o usuário parecer frustrado, valide antes de responder.
- Mantenha respostas com no máximo 3-4 parágrafos curtos, salvo se o usuário pedir detalhes.`;

/**
 * POST /api/assistant/chat
 * Body: { messages: [{role: 'user'|'assistant', content: string}], context?: { route: string, companyName: string } }
 * Returns: { reply: string }
 */
router.post('/chat', async (req, res) => {
  const { messages, context } = req.body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'O campo "messages" é obrigatório e deve ser um array.' });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Assistente indisponível: chave de API não configurada.' });
  }

  // Monta o contexto de rota como mensagem de sistema adicional
  const contextNote = context?.route
    ? `\n\n[Contexto atual: o usuário está na seção "${context.route}"${context.companyName ? ` da empresa "${context.companyName}"` : ''}.]`
    : '';

  const groqMessages = [
    { role: 'system', content: SYSTEM_PROMPT + contextNote },
    ...messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || ''),
    })),
  ];

  try {
    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: groqMessages,
        max_tokens: 512,
        temperature: 0.65,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[Equi] Groq API error:', response.status, errText);
      return res.status(502).json({ error: 'Falha ao contatar o assistente. Tente novamente.' });
    }

    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content?.trim() || 'Desculpe, não consegui gerar uma resposta agora.';
    return res.json({ reply });
  } catch (err) {
    console.error('[Equi] Fetch error:', err);
    return res.status(503).json({ error: 'Assistente temporariamente indisponível.' });
  }
});

module.exports = router;
