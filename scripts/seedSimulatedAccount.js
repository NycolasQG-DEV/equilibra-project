const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const { snapshotInstrument } = require('../src/domain/instruments');
const { aggregate, summarizeDistribution, compareReports } = require('../src/domain/analysis');
const { classifyFactor, evaluateTrend } = require('../src/config/referenceBands');
const { generateContextualInsights } = require('../src/domain/contextualInsights');
const passwordService = require('../src/services/passwordService');

let buildCycleReport = null;
try {
  ({ buildCycleReport } = require('../src/domain/reporting'));
} catch {
  // Fallback when optional runtime dependencies (e.g. @supabase/supabase-js) are not installed.
}

const ALL_COLLECTIONS = [
  'accounts',
  'organizations',
  'members',
  'groups',
  'surveys',
  'reports',
  'invitations',
  'responses',
  'sessions',
  'management',
  'evidences',
];

const FIRST_NAMES = [
  'Ana', 'Bruno', 'Camila', 'Daniel', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique',
  'Isabela', 'João', 'Karina', 'Lucas', 'Mariana', 'Natália', 'Otávio', 'Patrícia',
  'Rafael', 'Sofia', 'Thiago', 'Vanessa', 'Vinícius', 'Beatriz', 'Caio', 'Larissa',
  'Mateus', 'Renata', 'Rodrigo', 'Tatiana', 'Diego', 'Fernanda',
];

const LAST_NAMES = [
  'Silva', 'Santos', 'Oliveira', 'Souza', 'Pereira', 'Costa', 'Rodrigues', 'Almeida',
  'Nascimento', 'Lima', 'Araújo', 'Fernandes', 'Carvalho', 'Gomes', 'Martins',
  'Rocha', 'Ribeiro', 'Alves', 'Monteiro', 'Mendes', 'Barros', 'Freitas', 'Barbosa',
];

const COMPANY_PREFIXES = [
  'Horizonte', 'Vértice', 'Alvorada', 'NorteSul', 'Atlas', 'Aurora', 'Prisma', 'Impulso',
];

const COMPANY_SECTORS = [
  'Logística', 'Tecnologia', 'Serviços', 'Engenharia', 'Manufatura', 'Comércio',
];

const DEPARTMENT_TEMPLATES = [
  { key: 'operacoes', name: 'Operações', color: '#2E7D52', min: 18, max: 28 },
  { key: 'tecnologia', name: 'Tecnologia', color: '#432874', min: 12, max: 22 },
  { key: 'comercial', name: 'Comercial & Vendas', color: '#C25E00', min: 10, max: 18 },
  { key: 'atendimento', name: 'Atendimento ao Cliente', color: '#0070BA', min: 10, max: 16 },
  { key: 'financeiro', name: 'Financeiro', color: '#7B1FA2', min: 6, max: 10 },
  { key: 'rh', name: 'Recursos Humanos', color: '#C2185B', min: 5, max: 8 },
];

const FACTORS = [
  'demandas',
  'autonomia',
  'apoio',
  'relacoes',
  'reconhecimento',
  'jornada',
  'mudancas',
  'seguranca',
];

function hash(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function uuid() {
  return crypto.randomUUID();
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(list) {
  return list[randInt(0, list.length - 1)];
}

function daysAgo(days) {
  return new Date(Date.now() - days * 86400000);
}

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

function slugify(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseArgs(argv) {
  const opts = {};
  for (const arg of argv) {
    if (arg === '--local') opts.local = true;
    else if (arg === '--supabase') opts.supabase = true;
    else if (arg.startsWith('--dir=')) {
      opts.dir = arg.slice(6);
      opts.local = true;
    } else if (arg.startsWith('--email=')) opts.email = arg.slice(8);
    else if (arg.startsWith('--company=')) opts.company = arg.slice(10);
    else if (arg.startsWith('--supabase-url=')) opts.supabaseUrl = arg.slice(15);
    else if (arg.startsWith('--supabase-key=')) opts.supabaseKey = arg.slice(15);
  }
  return opts;
}

async function upsertSupabaseTable(url, key, table, items) {
  if (!items.length) return;
  const now = new Date().toISOString();
  const rows = items.map((item, idx) => ({
    id: String(item.id || item.tokenHash || `${table}-${idx}`),
    data: item,
    updated_at: now,
  }));

  let sbClient = null;
  try {
    const { createClient } = require('@supabase/supabase-js');
    sbClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  } catch {
    // Fallback to built-in fetch against Supabase PostgREST when @supabase/supabase-js is not installed.
  }

  const BATCH_SIZE = 100;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    if (sbClient) {
      const { error } = await sbClient.from(table).upsert(batch, { onConflict: 'id' });
      if (error) throw new Error(`[Supabase] Upsert em "${table}": ${error.message}`);
    } else {
      const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${table}?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(batch),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`[Supabase] Upsert em "${table}" falhou (${res.status}): ${body}`);
      }
    }
  }
}

function loadJson(dataDir, name) {
  const filePath = path.join(dataDir, `${name}.json`);
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function saveJson(dataDir, name, data) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function ensureAllCollections(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  for (const name of ALL_COLLECTIONS) {
    const filePath = path.join(dataDir, `${name}.json`);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, '[]\n', 'utf8');
    }
  }
}

/**
 * Generates realistic 1-5 Likert answers for each factor based on weight profiles.
 */
function generateAnswers(count, factorWeights) {
  const rows = Array.from({ length: count }, () => ({}));
  for (const factor of FACTORS) {
    const weights = factorWeights[factor] || [0.1, 0.2, 0.3, 0.25, 0.15];
    const total = weights.reduce((acc, w) => acc + w, 0);
    const probs = weights.map((w) => w / total);

    for (let i = 0; i < count; i++) {
      const r = Math.random();
      let acc = 0;
      let score = 3;
      for (let s = 0; s < 5; s++) {
        acc += probs[s];
        if (r <= acc) {
          score = s + 1;
          break;
        }
      }
      rows[i][factor] = score;
    }
  }
  return rows;
}

/**
 * Fallback report builder when reporting.js cannot be loaded without node_modules.
 */
function buildFallbackReport({ survey, instrument, responses, previousReports }) {
  const rawAggregate = aggregate(responses, instrument);
  const distribution = summarizeDistribution(responses, instrument);
  const factors = rawAggregate.map((item) => ({
    ...item,
    band: classifyFactor(item.average, instrument),
    delta: null,
    trend: null,
    previousAverage: null,
  }));

  const currentObj = {
    id: survey.id,
    surveyId: survey.id,
    published: true,
    instrument: { id: instrument.id, version: instrument.version },
    audienceFingerprint: survey.audienceFingerprint,
    audienceScopeFingerprint: survey.audienceScopeFingerprint,
    closedAt: survey.closedAt,
    result: rawAggregate,
  };

  let comparison = {
    comparable: false,
    previousId: null,
    previousCycle: null,
    reason: 'Ciclo inaugural ou sem ciclos anteriores compatíveis com o mesmo instrumento.',
    factors: null,
  };

  const compatiblePrev = (previousReports || [])
    .filter((r) => r.published && r.instrument?.id === instrument.id && r.instrument?.version === instrument.version)
    .sort((a, b) => new Date(b.closedAt) - new Date(a.closedAt));

  if (compatiblePrev.length > 0) {
    const prevReport = compatiblePrev[0];
    const compResult = compareReports(currentObj, prevReport);
    if (compResult.comparable) {
      comparison = {
        comparable: true,
        comparisonBasis: compResult.comparisonBasis,
        previousId: prevReport.id,
        previousCycle: prevReport.cycle,
        reason: null,
        factors: compResult.factors.map((f) => ({
          key: f.key,
          label: f.label,
          average: f.average,
          previous: f.previous,
          delta: f.delta,
          trend: evaluateTrend(f.delta),
        })),
      };
      for (const f of factors) {
        const match = comparison.factors.find((cf) => cf.key === f.key);
        if (match) {
          f.delta = match.delta;
          f.trend = match.trend;
          f.previousAverage = match.previous;
        }
      }
    }
  }

  const timeline = [
    ...compatiblePrev.slice().sort((a, b) => new Date(a.closedAt) - new Date(b.closedAt)),
    { cycle: survey.cycle, closedAt: survey.closedAt, result: rawAggregate, responseCount: responses.length },
  ];
  const historicalSeries = {};
  for (const f of factors) {
    historicalSeries[f.key] = timeline
      .map((item) => {
        const found = item.result.find((r) => r.key === f.key);
        return found ? { cycle: item.cycle, closedAt: item.closedAt, average: found.average, n: item.responseCount } : null;
      })
      .filter(Boolean);
  }

  return {
    id: `rep-${survey.id}`,
    accountId: survey.accountId,
    surveyId: survey.id,
    title: survey.title,
    cycle: survey.cycle,
    model: survey.model,
    groupName: 'Geral',
    closedAt: survey.closedAt,
    published: true,
    responseCount: responses.length,
    result: rawAggregate,
    factors,
    distribution,
    comparison,
    historicalSeries,
    contextualInsights: generateContextualInsights(factors, survey.companyContext || null, comparison),
    instrument,
    audienceFingerprint: survey.audienceFingerprint,
    audienceScopeFingerprint: survey.audienceScopeFingerprint,
    methodology: instrument.methodology || 'Questionário exploratório, versão 1',
    schemaVersion: 2,
  };
}

function createReportForSurvey({ survey, instrument, responses, previousReports, previousSurveys }) {
  if (buildCycleReport) {
    return buildCycleReport({
      survey,
      instrument,
      responses,
      previousReports,
      previousSurveys,
      minResults: 5,
    });
  }
  return buildFallbackReport({ survey, instrument, responses, previousReports });
}

async function runSimulatedSeed(cliOpts = {}) {
  const useLocal = Boolean(cliOpts.local && !cliOpts.supabase);
  const supabaseUrl = String(cliOpts.supabaseUrl || process.env.SUPABASE_URL || '').trim();
  const supabaseKey = String(cliOpts.supabaseKey || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!useLocal && (!supabaseUrl || !supabaseKey)) {
    throw new Error(
      'Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (no .env ou variáveis de ambiente) para aplicar no Supabase, ou passe --local para gravar em arquivo.'
    );
  }

  const dataDir = useLocal
    ? path.resolve(cliOpts.dir || process.env.EQUILIBRA_DATA_DIR || path.join(__dirname, '..', 'data'))
    : null;
  if (useLocal) ensureAllCollections(dataDir);

  const accId = uuid();
  const orgId = uuid();
  const shortTag = accId.slice(0, 6);
  const companyName = cliOpts.company || `${pick(COMPANY_PREFIXES)} ${pick(COMPANY_SECTORS)} [SIMULADA]`;
  const managerFirst = pick(FIRST_NAMES);
  const managerLast = pick(LAST_NAMES);
  const managerName = `${managerFirst} ${managerLast}`;
  const emailDomain = `${slugify(companyName.replace('[SIMULADA]', ''))}.com.br`;
  const email = cliOpts.email || `${slugify(managerFirst)}.${shortTag}@${emailDomain}`;
  const passwordPlain = 'Equilibra2026!';
  const accountCreatedAt = daysAgo(420).toISOString();

  const companyContext = {
    size: '50-249',
    sector: pick(COMPANY_SECTORS),
    workModel: 'Híbrido',
    city: 'São Paulo',
    state: 'SP',
  };

  const account = {
    id: accId,
    organizationId: orgId,
    company: companyName,
    name: managerName,
    email,
    role: 'owner',
    companyContext,
    passwordHash: passwordService.derive(passwordPlain),
    createdAt: accountCreatedAt,
  };

  const organization = {
    id: orgId,
    name: companyName,
    ownerId: accId,
    companyContext,
    createdAt: accountCreatedAt,
  };

  // 1. Employees & Groups
  const newMembers = [];
  const newGroups = [];
  const allMemberIds = [];
  const memberSegmentMap = {};
  const usedEmails = new Set();

  for (const dept of DEPARTMENT_TEMPLATES) {
    const deptCount = randInt(dept.min, dept.max);
    const deptGroupId = `grp-${shortTag}-${dept.key}`;
    const deptMemberIds = [];

    for (let i = 0; i < deptCount; i++) {
      const fName = pick(FIRST_NAMES);
      const lName = pick(LAST_NAMES);
      let memberEmail = `${slugify(fName)}.${slugify(lName)}@${emailDomain}`;
      let suffix = 1;
      while (usedEmails.has(memberEmail)) {
        memberEmail = `${slugify(fName)}.${slugify(lName)}${suffix++}@${emailDomain}`;
      }
      usedEmails.add(memberEmail);

      const mId = uuid();
      newMembers.push({
        id: mId,
        accountId: accId,
        name: `${fName} ${lName}`,
        email: memberEmail,
        createdAt: daysAgo(randInt(380, 415)).toISOString(),
      });
      deptMemberIds.push(mId);
      allMemberIds.push(mId);
      memberSegmentMap[mId] = deptGroupId;
    }

    newGroups.push({
      id: deptGroupId,
      accountId: accId,
      name: dept.name,
      memberIds: deptMemberIds,
      color: dept.color,
      createdAt: daysAgo(415).toISOString(),
    });
  }

  const generalGroupId = `grp-${shortTag}-geral`;
  const generalGroup = {
    id: generalGroupId,
    accountId: accId,
    name: 'Geral',
    memberIds: [...allMemberIds],
    color: '#581c43',
    createdAt: daysAgo(415).toISOString(),
  };
  newGroups.unshift(generalGroup);

  const segmentsSnapshot = newGroups
    .filter((g) => g.id !== generalGroupId)
    .map((g) => ({ id: g.id, name: g.name, invited: g.memberIds.length }));

  const instrument = snapshotInstrument('Diagnóstico inicial');
  const audienceFingerprint = hash([...allMemberIds].sort().join(':'));
  const audienceScopeFingerprint = hash(generalGroupId);

  // 2. 4 Previous Closed Cycles (showing realistic evolution across cycles)
  const cycleConfigs = [
    {
      cycle: 'Ciclo 1',
      title: 'Diagnóstico Psicossocial — Ciclo 1',
      openedDaysAgo: 350,
      closedDaysAgo: 335,
      participationRate: 0.76,
      weights: {
        demandas: [0.22, 0.30, 0.25, 0.15, 0.08],
        autonomia: [0.12, 0.24, 0.30, 0.24, 0.10],
        apoio: [0.10, 0.20, 0.32, 0.26, 0.12],
        relacoes: [0.08, 0.16, 0.28, 0.32, 0.16],
        reconhecimento: [0.18, 0.28, 0.28, 0.18, 0.08],
        jornada: [0.25, 0.28, 0.24, 0.15, 0.08],
        mudancas: [0.16, 0.26, 0.30, 0.20, 0.08],
        seguranca: [0.08, 0.14, 0.28, 0.34, 0.16],
      },
    },
    {
      cycle: 'Ciclo 2',
      title: 'Diagnóstico Psicossocial — Ciclo 2',
      openedDaysAgo: 260,
      closedDaysAgo: 245,
      participationRate: 0.80,
      weights: {
        demandas: [0.16, 0.24, 0.28, 0.22, 0.10],
        autonomia: [0.10, 0.18, 0.30, 0.28, 0.14],
        apoio: [0.08, 0.16, 0.28, 0.32, 0.16],
        relacoes: [0.06, 0.14, 0.26, 0.34, 0.20],
        reconhecimento: [0.15, 0.24, 0.30, 0.22, 0.09],
        jornada: [0.18, 0.24, 0.26, 0.22, 0.10],
        mudancas: [0.14, 0.22, 0.30, 0.24, 0.10],
        seguranca: [0.07, 0.12, 0.26, 0.35, 0.20],
      },
    },
    {
      cycle: 'Ciclo 3',
      title: 'Diagnóstico Psicossocial — Ciclo 3',
      openedDaysAgo: 170,
      closedDaysAgo: 155,
      participationRate: 0.84,
      weights: {
        demandas: [0.12, 0.20, 0.28, 0.26, 0.14],
        autonomia: [0.07, 0.14, 0.26, 0.34, 0.19],
        apoio: [0.06, 0.12, 0.26, 0.36, 0.20],
        relacoes: [0.05, 0.12, 0.24, 0.36, 0.23],
        reconhecimento: [0.18, 0.26, 0.28, 0.20, 0.08], // slight dip to generate mixed trend
        jornada: [0.12, 0.18, 0.28, 0.28, 0.14],
        mudancas: [0.10, 0.18, 0.30, 0.28, 0.14],
        seguranca: [0.05, 0.10, 0.24, 0.37, 0.24],
      },
    },
    {
      cycle: 'Ciclo 4',
      title: 'Diagnóstico Psicossocial — Ciclo 4',
      openedDaysAgo: 80,
      closedDaysAgo: 65,
      participationRate: 0.87,
      weights: {
        demandas: [0.09, 0.16, 0.27, 0.31, 0.17],
        autonomia: [0.05, 0.11, 0.24, 0.36, 0.24],
        apoio: [0.05, 0.10, 0.24, 0.37, 0.24],
        relacoes: [0.04, 0.10, 0.22, 0.38, 0.26],
        reconhecimento: [0.08, 0.15, 0.26, 0.33, 0.18], // recovered
        jornada: [0.15, 0.22, 0.28, 0.23, 0.12], // slight worsening to show varied deltas
        mudancas: [0.08, 0.15, 0.27, 0.32, 0.18],
        seguranca: [0.04, 0.08, 0.22, 0.38, 0.28],
      },
    },
  ];

  const newSurveys = [];
  const newInvitations = [];
  const newResponses = [];
  const newReports = [];
  const closedSurveyObjs = [];

  for (const cfg of cycleConfigs) {
    const surveyId = uuid();
    const openedAt = daysAgo(cfg.openedDaysAgo).toISOString();
    const closedAt = daysAgo(cfg.closedDaysAgo).toISOString();
    const submittedDay = closedAt.slice(0, 10);
    const respondingCount = Math.max(25, Math.round(allMemberIds.length * cfg.participationRate));
    const shuffledMembers = [...allMemberIds].sort(() => Math.random() - 0.5);
    const answersBatch = generateAnswers(respondingCount, cfg.weights);
    const surveyResponses = [];

    for (let i = 0; i < shuffledMembers.length; i++) {
      const mId = shuffledMembers[i];
      const segId = memberSegmentMap[mId];
      const answered = i < respondingCount;
      const tokenHash = hash(`${surveyId}:${mId}:${Math.random()}`);

      newInvitations.push({
        id: uuid(),
        accountId: accId,
        surveyId,
        tokenHash,
        segmentId: segId,
        used: answered,
        usedDay: answered ? submittedDay : null,
        createdAt: openedAt,
      });

      if (answered) {
        const resp = {
          id: uuid(),
          accountId: accId,
          surveyId,
          segmentId: segId,
          submittedDay,
          answers: answersBatch[i],
        };
        surveyResponses.push(resp);
        newResponses.push(resp);
      }
    }

    const surveyObj = {
      id: surveyId,
      accountId: accId,
      title: cfg.title,
      cycle: cfg.cycle,
      model: instrument.name,
      groupIds: [generalGroupId],
      groupId: generalGroupId,
      memberIds: [...allMemberIds],
      segments: segmentsSnapshot,
      companyContext,
      participationTarget: 0.70,
      startsAt: openedAt,
      endsAt: closedAt,
      status: 'closed',
      createdAt: openedAt,
      openedAt,
      closedAt,
      instrument,
      collectionChannel: 'web',
      audienceFingerprint,
      audienceScopeFingerprint,
      groupNamesSnapshot: ['Geral'],
      responseCount: surveyResponses.length,
      result: null,
    };

    const report = createReportForSurvey({
      survey: surveyObj,
      instrument,
      responses: surveyResponses,
      previousReports: newReports,
      previousSurveys: closedSurveyObjs,
    });

    surveyObj.result = report.published ? report.result : null;
    closedSurveyObjs.push(surveyObj);
    newSurveys.push(surveyObj);
    newReports.push(report);
  }

  // 3. 1 Survey In Progress (status: 'open')
  const openSurveyId = uuid();
  const openStartedAt = daysAgo(5).toISOString();
  const openEndsAt = daysFromNow(10).toISOString();
  const openRate = 0.45 + Math.random() * 0.2;
  const openRespondingCount = Math.round(allMemberIds.length * openRate);
  const openShuffled = [...allMemberIds].sort(() => Math.random() - 0.5);
  const openAnswers = generateAnswers(openRespondingCount, cycleConfigs[3].weights);

  for (let i = 0; i < openShuffled.length; i++) {
    const mId = openShuffled[i];
    const segId = memberSegmentMap[mId];
    const answered = i < openRespondingCount;
    const tokenHash = hash(`${openSurveyId}:${mId}:${Math.random()}`);
    const dayStr = daysAgo(randInt(0, 4)).toISOString().slice(0, 10);

    newInvitations.push({
      id: uuid(),
      accountId: accId,
      surveyId: openSurveyId,
      tokenHash,
      segmentId: segId,
      used: answered,
      usedDay: answered ? dayStr : null,
      createdAt: openStartedAt,
    });

    if (answered) {
      newResponses.push({
        id: uuid(),
        accountId: accId,
        surveyId: openSurveyId,
        segmentId: segId,
        submittedDay: dayStr,
        answers: openAnswers[i],
      });
    }
  }

  newSurveys.push({
    id: openSurveyId,
    accountId: accId,
    title: 'Diagnóstico Psicossocial — Ciclo 5',
    cycle: 'Ciclo 5',
    model: instrument.name,
    groupIds: [generalGroupId],
    groupId: generalGroupId,
    memberIds: [...allMemberIds],
    segments: segmentsSnapshot,
    companyContext,
    participationTarget: 0.70,
    startsAt: openStartedAt,
    endsAt: openEndsAt,
    status: 'open',
    createdAt: openStartedAt,
    openedAt: openStartedAt,
    instrument,
    collectionChannel: 'web',
    audienceFingerprint,
    audienceScopeFingerprint,
    groupNamesSnapshot: ['Geral'],
    responseCount: openRespondingCount,
  });

  // 4. 1 Survey Waiting for Next Cycle (status: 'draft')
  const nextStartsAt = daysFromNow(15).toISOString();
  const nextEndsAt = daysFromNow(30).toISOString();
  newSurveys.push({
    id: uuid(),
    accountId: accId,
    title: 'Diagnóstico Psicossocial — Ciclo 6',
    cycle: 'Ciclo 6',
    model: instrument.name,
    groupIds: [generalGroupId],
    groupId: generalGroupId,
    memberIds: [...allMemberIds],
    segments: segmentsSnapshot,
    companyContext,
    participationTarget: 0.70,
    startsAt: nextStartsAt,
    endsAt: nextEndsAt,
    status: 'draft',
    createdAt: daysAgo(2).toISOString(),
    instrument,
    collectionChannel: 'web',
    audienceFingerprint,
    audienceScopeFingerprint,
    groupNamesSnapshot: ['Geral'],
  });

  // 5. Management (Assessments, Actions, Audit Trail)
  const latestClosedSurvey = closedSurveyObjs[closedSurveyObjs.length - 1];
  const assessmentId = uuid();
  const assessments = [
    {
      id: assessmentId,
      surveyId: latestClosedSurvey.id,
      title: `Avaliação NR-1 — ${latestClosedSurvey.cycle}`,
      status: 'completed',
      createdAt: latestClosedSurvey.closedAt,
    },
  ];

  const actions = [
    {
      id: uuid(),
      assessmentId,
      title: 'Revisão de metas e redistribuição de demandas críticas em Operações',
      priority: 'high',
      owner: managerName,
      status: 'completed',
      dueDate: daysAgo(30).toISOString(),
      effectiveReviewDate: daysFromNow(20).toISOString(),
      evidence: [
        {
          id: uuid(),
          filename: 'ata_redistribuicao_demandas.pdf',
          registeredAt: daysAgo(32).toISOString(),
        },
      ],
      createdAt: daysAgo(60).toISOString(),
    },
    {
      id: uuid(),
      assessmentId,
      title: 'Programa de feedback contínuo e reconhecimento entre lideranças',
      priority: 'medium',
      owner: managerName,
      status: 'in_progress',
      dueDate: daysFromNow(18).toISOString(),
      createdAt: daysAgo(45).toISOString(),
    },
    {
      id: uuid(),
      assessmentId,
      title: 'Política de desconexão e controle de horas extras fora do expediente',
      priority: 'high',
      owner: managerName,
      status: 'in_progress',
      dueDate: daysAgo(5).toISOString(),
      createdAt: daysAgo(50).toISOString(),
    },
  ];

  const audit = [];
  function pushAudit(action, entityId, actorName, actorId, timestamp, after = null) {
    const previousHash = audit.length > 0 ? audit[audit.length - 1].hash : '0'.repeat(64);
    const entry = {
      id: uuid(),
      action,
      entityId,
      actorName,
      actorId,
      timestamp,
      previousHash,
      ...(after ? { after } : {}),
    };
    entry.hash = hash(JSON.stringify(entry));
    audit.push(entry);
  }

  pushAudit('workspace.created', accId, 'Sistema', 'system', accountCreatedAt);
  for (const s of closedSurveyObjs) {
    pushAudit('survey.closed', s.id, managerName, accId, s.closedAt, { cycle: s.cycle, responseCount: s.responseCount });
  }
  pushAudit('survey.opened', openSurveyId, managerName, accId, openStartedAt, { cycle: 'Ciclo 5' });

  const newManagement = {
    id: accId,
    retentionMonths: 24,
    assessments,
    actions,
    audit,
    invitations: [],
    schedules: [],
    aiHistory: [],
    recovery: [],
  };

  // 6. Persist to Supabase (default) or local JSON (--local / --dir)
  if (useLocal) {
    saveJson(dataDir, 'accounts', [...loadJson(dataDir, 'accounts'), account]);
    saveJson(dataDir, 'organizations', [...loadJson(dataDir, 'organizations'), organization]);
    saveJson(dataDir, 'members', [...loadJson(dataDir, 'members'), ...newMembers]);
    saveJson(dataDir, 'groups', [...loadJson(dataDir, 'groups'), ...newGroups]);
    saveJson(dataDir, 'surveys', [...loadJson(dataDir, 'surveys'), ...newSurveys]);
    saveJson(dataDir, 'reports', [...loadJson(dataDir, 'reports'), ...newReports]);
    saveJson(dataDir, 'invitations', [...loadJson(dataDir, 'invitations'), ...newInvitations]);
    saveJson(dataDir, 'responses', [...loadJson(dataDir, 'responses'), ...newResponses]);
    saveJson(dataDir, 'management', [...loadJson(dataDir, 'management'), newManagement]);
  } else {
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'accounts', [account]);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'organizations', [organization]);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'members', newMembers);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'groups', newGroups);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'surveys', newSurveys);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'reports', newReports);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'invitations', newInvitations);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'responses', newResponses);
    await upsertSupabaseTable(supabaseUrl, supabaseKey, 'management', [newManagement]);
  }

  const latestReport = newReports[newReports.length - 1];
  console.log('=== CONTA SIMULADA CRIADA COM SUCESSO ===');
  console.log(`Destino:            ${useLocal ? dataDir : `Supabase (${supabaseUrl})`}`);
  console.log(`Empresa:            ${companyName}`);
  console.log(`Gestor:             ${managerName}`);
  console.log(`E-mail de acesso:   ${email}`);
  console.log(`Senha:              ${passwordPlain}`);
  console.log(`Funcionários:       ${newMembers.length} em ${newGroups.length - 1} áreas (+ Geral)`);
  console.log(`Pesquisas:          ${newSurveys.length} (4 ciclos concluídos, 1 em andamento, 1 aguardando próximo ciclo)`);
  console.log(`Relatórios:         ${newReports.length} publicados com histórico e comparativo entre ciclos`);
  if (latestReport?.comparison?.comparable) {
    const summaryDeltas = latestReport.comparison.factors
      .map((f) => `${f.label}: ${f.delta > 0 ? '+' : ''}${f.delta} (${f.trend})`)
      .join(' | ');
    console.log(`Comparativo (${latestReport.comparison.previousCycle} -> ${latestReport.cycle}):`);
    console.log(`  ${summaryDeltas}`);
  }

  return {
    account,
    dataDir,
    membersCount: newMembers.length,
    surveysCount: newSurveys.length,
    reportsCount: newReports.length,
  };
}

if (require.main === module) {
  const cliOpts = parseArgs(process.argv.slice(2));
  runSimulatedSeed(cliOpts).catch((err) => {
    console.error(`Erro ao criar conta simulada: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { runSimulatedSeed };
