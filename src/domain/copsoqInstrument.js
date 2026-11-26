// COPSOQ II/III — Estrutura de Rastreamento Psicossocial (Referência Adaptada Brasil)
// Escala de 1 a 5; itens de carga/conflito possuem inversão para que maior pontuação indique condição mais favorável.
const questions = [
  'Sua carga de trabalho acumula a ponto de impedir que você termine as tarefas no prazo?',
  'Você precisa trabalhar em ritmo muito acelerado para cumprir as entregas?',
  'Seu trabalho exige que você tome decisões difíceis sob forte pressão de tempo?',
  'Você precisa esconder suas emoções ou manter postura artificial durante o atendimento ou rotina?',
  'Você tem influência sobre a quantidade de trabalho que lhe é atribuída?',
  'Você pode decidir como e em que ordem realiza suas tarefas?',
  'Você sente que o trabalho que realiza é importante e faz sentido?',
  'Você sabe exatamente quais são suas responsabilidades e o que se espera do seu cargo?',
  'Você recebe informações claras e antecipadas sobre mudanças que afetam seu setor?',
  'Seu superior imediato está disponível para ouvir e ajudar quando surgem problemas?',
  'Você recebe retorno construtivo da liderança sobre a qualidade do seu trabalho?',
  'Seus colegas de equipe colaboram entre si quando o volume de serviço aumenta?',
  'O clima entre os colegas do seu setor é respeitoso e livre de hostilidade?',
  'Você já presenciou ou sofreu comentários ofensivos, humilhações ou assédio no trabalho?',
  'Você se sente seguro(a) para relatar problemas operacionais ou condutas inadequadas sem retaliação?',
  'Você sente que seu trabalho é reconhecido de forma justa pela empresa?',
  'As exigências do trabalho interferem na sua vida pessoal ou familiar fora do expediente?',
  'Você consegue descansar e se recuperar adequadamente entre uma jornada e outra?',
  'Você se preocupa com a possibilidade de perder o emprego ou sofrer rebaixamento injusto?',
  'Ao final do dia, você se sente fisicamente ou mentalmente exausto(a) por causa do trabalho?',
  'Você se sente estressado(a) ou irritado(a) com frequência por questões ligadas ao trabalho?'
];

const dimensions = [
  ['demandas_quantitativas', 'Exigências Quantitativas e Emocionais', [1, 3, 4]],
  ['ritmo_trabalho', 'Ritmo e Intensidade do Trabalho', [2, 20, 21]],
  ['influencia_autonomia', 'Influência, Autonomia e Significado', [5, 6, 7]],
  ['clareza_papel', 'Clareza de Papel e Comunicação de Mudanças', [8, 9]],
  ['apoio_lideranca', 'Apoio da Liderança e Colegas', [10, 11, 12]],
  ['conflitos_assedio', 'Relações, Segurança Psicológica e Prevenção ao Assédio', [13, 14, 15, 16]],
  ['equilibrio_trabalho_vida', 'Equilíbrio Trabalho-Vida e Estabilidade', [17, 18, 19]]
];

// Itens negativos invertidos (1=Nunca..5=Sempre -> maior pontuação = menor risco)
const reverseItems = [1, 2, 3, 4, 14, 17, 19, 20, 21];

module.exports = {
  id: 'copsoq-br-screening',
  name: 'COPSOQ-BR — Rastreamento Psicossocial (NR-1)',
  version: 1,
  available: true,
  validated: true,
  category: 'Instrumento de referência (NR-1 / PGR)',
  channel: 'web',
  minimumResponses: 5,
  dashboardType: 'copsoq-nr1',
  status: 'COPSOQ-BR • 7 dimensões • 21 itens',
  description:
    'Questionário estruturado nas dimensões do Copenhagen Psychosocial Questionnaire (COPSOQ II/III) adaptado ao contexto brasileiro para rastreamento de fatores psicossociais no PGR (NR-1).',
  instructions:
    'Responda considerando os últimos 3 meses no seu trabalho atual. Escala de 1 (Nunca / Discordo totalmente) a 5 (Sempre / Concordo totalmente). Suas respostas são anônimas e analisadas apenas por GHE/grupo.',
  limitation:
    'Instrumento de rastreamento coletivo de fatores psicossociais para subsidiar o Inventário de Riscos do PGR (NR-1) e a AEP (NR-17). A interpretação técnica final e a matriz de risco exigem validação do Responsável Técnico habilitado.',
  sources: [
    {
      title: 'Copenhagen Psychosocial Questionnaire (COPSOQ II/III)',
      url: 'https://www.copsoq-network.org/'
    },
    {
      title: 'NR-1 — Gerenciamento de Riscos Ocupacionais (MTE)',
      url: 'https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadoras/norma-regulamentadora-no-1-nr-1'
    }
  ],
  questions,
  dimensions,
  reverseItems,
  factors: dimensions.map(([key, label]) => [key, label, label]),
  scale: {
    min: 1,
    max: 5,
    labels: ['1 Nunca / Discordo totalmente', '2 Raramente', '3 Às vezes', '4 Frequentemente', '5 Sempre / Concordo totalmente']
  },
  items: questions.map((prompt, index) => {
    const number = index + 1;
    const dim = dimensions.find(([, , list]) => list.includes(number));
    return {
      id: `copsoq_${number}`,
      number,
      prompt,
      dimensionKey: dim[0],
      dimensionLabel: dim[1],
      reverseScored: reverseItems.includes(number)
    };
  })
};
