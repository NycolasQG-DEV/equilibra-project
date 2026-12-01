import React from 'react';

const sources = [
  { label: 'MTE — Perguntas e Respostas GRO/PGR (maio de 2026)', href: 'https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/PerguntaseRespostasGROPGRMaio2026.pdf' },
  { label: 'MTE — Manual de interpretação da NR-1', href: 'https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/manuais-e-publicacoes/manual_gro_pgr_da_nr_1.pdf' },
  { label: 'HSE — Survey tool: uso e limites', href: 'https://www.hse.gov.uk/stress/standards/step2/surveys.htm' },
  { label: 'HSE — Questionário publicado em português', href: 'https://www.hse.gov.uk/stress/assets/docs/portuguese.pdf' },
  { label: 'HSE — Manual do indicador', href: 'https://www.hse.gov.uk/stress/assets/docs/indicatortoolmanual.pdf' },
  { label: 'Open Government Licence v3.0', href: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/' },
  { label: 'CFP — Perguntas frequentes do SATEPSI', href: 'https://satepsi.cfp.org.br/faq.cfm' },
  { label: 'CNS — Resolução nº 510/2016 sobre pesquisa em Ciências Humanas e Sociais', href: 'https://www.gov.br/conselho-nacional-de-saude/pt-br/atos-normativos/resolucoes/2016/resolucao-no-510.pdf' },
  { label: 'Boa prática científica — desenvolvimento e validação de escalas', href: 'https://doi.org/10.3389/FPUBH.2018.00149' },
  { label: 'COPSOQ International Network — licença e diretrizes', href: 'https://www.copsoq-network.org/licence-guidelines-and-questionnaire' },
  { label: 'ICAO-25 — estudo de validade no Brasil (artigo científico)', href: 'https://pepsic.bvsalud.org/scielo.php?pid=S1984-66572020000300012&script=sci_abstract' },
  { label: 'COPSOQ II-Br — estudo brasileiro (RBSO/Fiocruz)', href: 'https://www.scielo.br/j/rbso/a/TqV5Fd6XGF8chdcY8byGK5S/?format=html&lang=pt' },
];

const qectItems = [
  ['Demandas e ritmo', [
    'Preciso acelerar meu ritmo para concluir o trabalho previsto.',
    'Recebo mais tarefas do que consigo concluir no tempo disponível.',
    'Preciso lidar com várias demandas urgentes ao mesmo tempo.',
    'O trabalho exige atenção intensa por períodos longos sem pausa suficiente.',
  ]],
  ['Autonomia e participação', [
    'Tenho pouca margem para decidir a ordem das minhas tarefas.',
    'Tenho pouca influência sobre como o trabalho é realizado.',
    'Mudanças que afetam minha rotina são decididas sem ouvir quem executa o trabalho.',
    'Tenho dificuldade para apontar problemas na organização do trabalho.',
  ]],
  ['Apoio da liderança', [
    'É difícil obter ajuda da liderança quando surge um problema de trabalho.',
    'Tenho dificuldade para conversar com a liderança sobre excesso de trabalho.',
    'As orientações da liderança chegam tarde para eu conseguir organizar meu trabalho.',
    'Quando relato um problema de trabalho, não recebo retorno sobre o encaminhamento.',
  ]],
  ['Cooperação entre colegas', [
    'Quando o trabalho aperta, não consigo contar com ajuda dos colegas.',
    'A equipe tem dificuldade para compartilhar informações necessárias ao trabalho.',
    'Conflitos entre colegas atrapalham a realização das tarefas.',
    'A distribuição do trabalho gera atritos frequentes na equipe.',
  ]],
  ['Respeito nas relações', [
    'No trabalho, sou tratado de forma desrespeitosa.',
    'Presencio comentários ou atitudes que constrangem pessoas da equipe.',
    'Tenho receio de sofrer consequências negativas por relatar um problema de trabalho.',
    'As divergências no trabalho são tratadas com hostilidade.',
  ]],
  ['Clareza de responsabilidades', [
    'Recebo orientações incompatíveis de pessoas diferentes.',
    'Não sei com clareza quais tarefas têm prioridade quando há conflito de prazos.',
    'Não está claro quem deve tomar decisões importantes para minha atividade.',
    'As responsabilidades da minha função mudam sem explicação suficiente.',
  ]],
  ['Comunicação de mudanças', [
    'Fico sabendo de mudanças no trabalho quando elas já estão sendo implantadas.',
    'Recebo informações insuficientes sobre como uma mudança afetará minha rotina.',
    'A equipe recebe pouco tempo ou apoio para se adaptar às mudanças.',
    'Mudanças de processo são comunicadas de formas diferentes por cada liderança.',
  ]],
  ['Jornada e recuperação', [
    'O trabalho dificulta que eu faça as pausas previstas.',
    'A jornada de trabalho deixa pouco tempo para me recuperar antes do próximo período.',
    'Preciso continuar pensando em tarefas pendentes durante meu tempo de descanso.',
    'Mudanças de horário dificultam organizar meu descanso e minha vida fora do trabalho.',
  ]],
];

const MethodologyView: React.FC = () => (
  <main className="min-h-screen bg-surface-subtle color-text-primary px-5 py-10 md:py-16">
    <article className="max-w-4xl mx-auto space-y-7">
      <header className="space-y-3">
        <a href="/" className="text-sm color-text-secondary no-underline">← Equilibra</a>
        <p className="badge badge-primary inline-flex">Transparência metodológica</p>
        <h1 className="text-3xl md:text-4xl font-bold m-0">Métodos, evidências e permissões</h1>
        <p className="text-base color-text-secondary leading-relaxed m-0">
          Página pública para verificar origem, licença, evidência e limites dos métodos disponíveis na plataforma.
          Revisão em 30/11/2026.
        </p>
      </header>

      <section className="card bg-surface border border-border p-5 md:p-7 space-y-3">
        <h2 className="text-xl font-semibold m-0">O que a plataforma pode afirmar</h2>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          A NR-1 não determina um questionário oficial único nem torna questionários obrigatórios. A organização escolhe métodos adequados ao trabalho e precisa integrar evidências, participação dos trabalhadores e análise técnica ao GRO/PGR e à AEP. Um formulário isolado não comprova conformidade.
        </p>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          O SATEPSI avalia testes psicológicos para uso profissional. Não é selo geral de questionários de SST nem certificação NR-1. Não há exigência geral de SATEPSI para um roteiro de gestão de riscos ocupacionais que não seja teste psicológico. Se um instrumento for usado para avaliação psicológica ou medir característica psicológica como teste, aplicam-se regras do CFP; o profissional deve conferir o parecer e as formas digital/remota permitidas no manual aprovado. A Equilibra não declara seus métodos certificados pelo MTE, CFP ou SATEPSI.
        </p>
      </section>

      <section className="card bg-surface border border-border p-5 md:p-7 space-y-3">
        <h2 className="text-xl font-semibold m-0">Disponível para coleta</h2>
        <h3 className="font-semibold m-0">Indicador HSE — 35 itens, texto publicado em português</h3>
        <ul className="text-sm color-text-secondary leading-relaxed space-y-2 pl-5 m-0">
          <li>Origem: Health and Safety Executive (HSE), ferramenta de indicador de padrões de gestão do estresse.</li>
          <li>Direito de uso: conteúdo de informação pública do HSE sob Open Government Licence v3.0; Equilibra atribui a fonte e não usa o logotipo do HSE.</li>
          <li>Fidelidade: redação portuguesa publicada pelo HSE e estrutura de 35 itens. Não é adaptação brasileira validada; a licença não significa endosso do HSE.</li>
          <li>Pontuação: médias descritivas nas sete subescalas e inversão dos itens indicados na metodologia. Não aplicamos normas brasileiras, percentis, corte clínico ou diagnóstico.</li>
          <li>Uso: ponto de partida para discussão coletiva e investigação das condições de trabalho. Não usar isoladamente para concluir conformidade ou risco.</li>
        </ul>
        <p className="text-xs color-text-muted m-0">Atribuição: contém informação pública do Health and Safety Executive (HSE) sob OGL v3.0. O HSE não endossa esta plataforma.</p>
      </section>

      <section className="card bg-surface border border-border p-5 md:p-7 space-y-3">
        <h2 className="text-xl font-semibold m-0">Roteiros próprios Equilibra</h2>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          Os demais roteiros próprios descritos no catálogo técnico são itens de escuta exploratória e não estão habilitados para novas coletas neste fluxo. Não são escalas validadas, testes psicológicos, instrumentos padronizados nem auditorias legais. Seus resultados são descritivos e precisam de confirmação por observação, escuta e avaliação técnica.
        </p>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          Referências a domínios como demanda, autonomia, apoio e relações descrevem temas de investigação. Não significam reprodução, validação ou equivalência com COPSOQ, MBI, ICAO ou escala de terceiros.
        </p>
      </section>

      <section className="card bg-surface border border-border p-5 md:p-7 space-y-3">
        <h2 className="text-xl font-semibold m-0">QECT Equilibra · versão 0.1.0</h2>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          Questionário original Equilibra, com 32 itens em oito dimensões: demandas e ritmo, autonomia e participação, apoio da liderança, cooperação entre colegas, respeito nas relações, clareza de responsabilidades, comunicação de mudanças, jornada e recuperação. Texto autoral; não reproduz itens de escalas de terceiros.
        </p>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          Status: experimental e ainda sem validação psicométrica. A coleta está bloqueada até revisão ética aplicável e preparo do fluxo de pesquisa. O desenho de relatório prevê médias descritivas por dimensão, sem semáforo, ponto de corte, score de risco ou recomendações automáticas. Não use para diagnóstico individual ou como prova de conformidade.
        </p>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          A escala vai de “Nunca” a “Sempre”; valores maiores indicam apenas maior frequência relatada das situações descritas. Não há faixa que defina risco baixo, médio ou alto.
        </p>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          Médias agregadas não bastam para validação psicométrica. Essa etapa exige protocolo ético aplicável, consentimento e base de pesquisa desidentificada; a plataforma ainda não oferece essa extração analítica.
        </p>
        <details className="border border-border rounded-lg p-4">
          <summary className="cursor-pointer font-semibold text-sm">Ver os 32 itens autorais do QECT</summary>
          <div className="mt-4 space-y-4">
            {qectItems.map(([dimension, items]) => (
              <section key={dimension as string}>
                <h3 className="font-semibold text-sm m-0">{dimension as string}</h3>
                <ol className="text-sm color-text-secondary list-decimal pl-5 mt-2 mb-0 space-y-1">
                  {(items as string[]).map((item) => <li key={item}>{item}</li>)}
                </ol>
              </section>
            ))}
          </div>
        </details>
        <p className="text-sm color-text-secondary leading-relaxed m-0">
          A validação requer revisão de conteúdo por especialistas e trabalhadores, entrevistas cognitivas, estudo piloto e análise psicométrica em amostra adequada. A pesquisa com participantes deve passar pela avaliação ética aplicável. Aprovação depende do projeto e da instância ética competente, não da plataforma.
        </p>
      </section>

      <section className="card bg-surface border border-border p-5 md:p-7 space-y-3">
        <h2 className="text-xl font-semibold m-0">Modelos em avaliação, não selecionáveis</h2>
        <ul className="text-sm color-text-secondary leading-relaxed space-y-2 pl-5 m-0">
          <li><strong>ICAO-25:</strong> há estudo brasileiro de evidências de validade. A licença para distribuir os itens dentro deste SaaS não foi confirmada; por isso, não está habilitado.</li>
          <li><strong>COPSOQ:</strong> a rede internacional publica licença CC BY-NC-ND 4.0, prevê uso comercial sob diretrizes e proíbe cobrar pelo questionário em si. Também determina contato com o membro nacional quando já existe versão validada no país. A versão brasileira, integração digital sem restrições incompatíveis e condições para esta oferta ainda precisam de confirmação; por isso, não está habilitado.</li>
          <li>Outros instrumentos de terceiros só entram após conferir versão, evidência adequada, direitos de uso, regras de pontuação e aplicação digital.</li>
        </ul>
      </section>

      <section className="card bg-surface border border-border p-5 md:p-7 space-y-3">
        <h2 className="text-xl font-semibold m-0">Fontes para conferência</h2>
        <ul className="grid md:grid-cols-2 gap-x-6 gap-y-2 list-disc pl-5 m-0 text-sm">
          {sources.map((source) => <li key={source.href}><a href={source.href} target="_blank" rel="noreferrer" className="text-primary underline">{source.label}</a></li>)}
        </ul>
        <p className="text-xs color-text-muted m-0">Estudos científicos sustentam evidências de uma versão e população específicas; não transferem automaticamente validação para versões alteradas ou outros contextos.</p>
      </section>

      <footer className="text-xs color-text-muted">Equilibra — transparência de métodos. Dúvidas sobre a aplicação devem ser avaliadas pelo responsável técnico de cada organização.</footer>
    </article>
  </main>
);

export default MethodologyView;
