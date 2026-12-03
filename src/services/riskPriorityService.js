const PRIORITY_METHOD = 'survey-signal-v1';

function automaticPriority(recommendation) {
  if (recommendation.kind === 'operational_signal') {
    const high = recommendation.level === 'atencao';
    return {
      priorityMethod: PRIORITY_METHOD,
      priorityLabel: high ? 'Prioridade alta' : 'Prioridade moderada',
      priorityRank: high ? 3 : 2,
      priorityBasis: recommendation.basis || 'Faixa preventiva interna do instrumento e resultado agregado do ciclo.',
      classification: high ? 'high' : 'medium',
    };
  }

  return {
    priorityMethod: PRIORITY_METHOD,
    priorityLabel: 'Acompanhar sinal',
    priorityRank: 1,
    priorityBasis: recommendation.basis || 'Diferença comparativa entre fatores deste ciclo, sem ponto de corte para classificar risco.',
    classification: 'pending',
  };
}

function automaticAssessmentText(recommendation, priority) {
  const context = String(recommendation.reason || '').trim();
  const decision = priority.priorityLabel === 'Acompanhar sinal'
    ? 'Sinal comparativo aprovado para acompanhamento. A pesquisa não permite converter esta diferença em severidade e probabilidade técnicas.'
    : `${priority.priorityLabel} atribuída automaticamente pela faixa preventiva do instrumento. A sugestão considera o resultado agregado; confirme a medida no contexto real do trabalho.`;
  return { context, decision };
}

module.exports = { PRIORITY_METHOD, automaticPriority, automaticAssessmentText };
