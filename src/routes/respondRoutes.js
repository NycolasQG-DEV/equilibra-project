const express = require('express');
const { read, write, writeMany } = require('../config/equilibraStorage');
const { surveyInstrument } = require('../domain/instruments');
const { createRateLimiter } = require('../config/rateLimiter');
const { id, hash, fail } = require('./shared/authContext');
const { closeCompletedSurveys } = require('../services/surveyLifecycle');

const router = express.Router();

const perTokenLimiter = createRateLimiter({
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => `respond-token:${req.ip || 'unknown'}:${req.params.token}`,
  message: 'Muitas tentativas para este convite. Aguarde alguns minutos.',
});

function findSurveyByParam(param) {
  const surveys = read('surveys');
  const direct = surveys.find((item) => item.id === param);
  if (direct) return { survey: direct, invitation: null };
  const invitation = read('invitations').find((item) => item.tokenHash === hash(param));
  if (invitation) {
    const survey = surveys.find((item) => item.id === invitation.surveyId);
    return { survey, invitation };
  }
  return { survey: null, invitation: null };
}

function hasAnsweredCookie(req, surveyId) {
  const cookieKey = `answered_${surveyId}`;
  const cookies = (req.headers.cookie || '').split(';').map((p) => p.trim());
  return cookies.some((p) => p.startsWith(`${cookieKey}=`));
}

router.get(['/respond/:token', '/responder/:token'], (req, res) => {
  const { survey, invitation } = findSurveyByParam(req.params.token);
  if (!survey) return fail(res, 404, 'Convite não encontrado.');
  if (survey.status !== 'open' || new Date(survey.endsAt).getTime() <= Date.now()) {
    return fail(res, 410, 'Pesquisa encerrada.');
  }
  const responses = read('responses').filter((item) => item.surveyId === survey.id);
  const maxResponses = survey.memberIds.length;
  if (responses.length >= maxResponses) {
    return fail(res, 409, 'Limite máximo de respostas atingido para este grupo.');
  }
  if (invitation && (invitation.used || invitation.usedAt)) {
    return fail(res, 409, 'Resposta já enviada.');
  }
  if (!invitation && hasAnsweredCookie(req, survey.id)) {
    return fail(res, 409, 'Resposta já enviada neste navegador.');
  }
  const instrument = surveyInstrument(survey);
  res.json({
    title: survey.title,
    model: survey.model,
    instrument: {
      id: instrument.id,
      version: instrument.version,
      name: instrument.name,
      validated: instrument.validated,
    },
    instructions: instrument.instructions,
    limitation: instrument.limitation,
    attribution: instrument.attribution,
    sources: instrument.sources,
    options: instrument.options,
    collectionChannel: 'web',
    factors: instrument.factors.map(([key, label, question]) => ({ key, label, question })),
    endsAt: survey.endsAt,
    maxResponses,
    responseCount: responses.length,
    isInvite: Boolean(invitation),
    segments: !invitation
      ? (survey.segments || []).map((s) => ({ id: s.id, name: s.name }))
      : [],
    groupName: survey.groupNamesSnapshot?.join(', ') || 'Geral',
  });
});

router.post(['/respond/:token', '/responder/:token'], perTokenLimiter, (req, res) => {
  const { survey, invitation } = findSurveyByParam(req.params.token);
  if (!survey) return fail(res, 404, 'Convite não encontrado.');
  if (survey.status === 'closed' && survey.closedReason === 'all_responses_received') {
    return fail(res, 409, 'Esta pesquisa já atingiu a quantidade limite de respostas para este grupo.');
  }
  if (survey.status !== 'open' || new Date(survey.endsAt).getTime() <= Date.now()) {
    return fail(res, 410, 'Pesquisa encerrada.');
  }
  const responses = read('responses');
  const currentResponses = responses.filter((item) => item.surveyId === survey.id);
  const maxResponses = survey.memberIds.length;
  if (currentResponses.length >= maxResponses) {
    return fail(
      res,
      409,
      'Esta pesquisa já atingiu a quantidade limite de respostas para este grupo.'
    );
  }
  if (invitation && (invitation.used || invitation.usedAt)) {
    return fail(res, 409, 'Resposta já enviada.');
  }
  if (!invitation && hasAnsweredCookie(req, survey.id)) {
    return fail(res, 409, 'Resposta já enviada neste navegador.');
  }
  const answers = req.body.answers;
  const factors = surveyInstrument(survey).factors;
  if (
    !answers ||
    typeof answers !== 'object' ||
    Array.isArray(answers) ||
    factors.some(([key]) => !Number.isInteger(answers[key]) || answers[key] < 1 || answers[key] > 5)
  ) {
    return fail(res, 400, 'Responda todas as questões de 1 a 5.');
  }

  const segmentId = invitation ? invitation.segmentId : req.body.segmentId || null;
  if (segmentId && !(survey.segments || []).some((segment) => segment.id === segmentId)) {
    return fail(res, 400, 'Selecione um setor válido para esta pesquisa.');
  }
  const submittedDay = new Date().toISOString().slice(0, 10);
  const newResponse = {
    id: id(),
    accountId: survey.accountId,
    surveyId: survey.id,
    segmentId,
    submittedDay,
    answers: Object.fromEntries(factors.map(([key]) => [key, answers[key]])),
  };

  // Embaralha posição no array para impedir correlação por ordem
  const insertIndex = Math.floor(Math.random() * (responses.length + 1));
  responses.splice(insertIndex, 0, newResponse);

  if (invitation) {
    const invitations = read('invitations');
    const inv = invitations.find((item) => item.id === invitation.id);
    if (inv) {
      inv.used = true;
      inv.usedDay = submittedDay;
      delete inv.usedAt;
    }
    writeMany({ responses, invitations });
  } else {
    write('responses', responses);
  }
  const completion = closeCompletedSurveys(survey.accountId);
  if (completion.closedIds.includes(survey.id)) {
    try {
      require('./shared/surveyHelpers').ensureReports(survey.accountId);
    } catch (error) {
      // Keep the participant's successful submission; scheduler retries report creation.
      console.error('[CYCLE-AUTOMATION] Relatório será recuperado pelo agendador:', error.message);
    }
  }
  res.cookie(`answered_${survey.id}`, '1', {
    maxAge: 90 * 86400000,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
  res.status(201).json({ ok: true });
});

module.exports = router;
