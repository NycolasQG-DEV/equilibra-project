const express = require("express");
const crypto = require("node:crypto");
const storage = require("../../config/equilibraStorage");
const {
  repo,
  DomainError,
  required,
  text,
  oneOf,
  validateAssessment,
  reportFor,
} = require("./context");
const { recommendationsForReport } = require("../../services/recommendationService");
const { contextForReport, redactSensitiveText } = require("../../services/organizationContextService");
const { contextualizeRecommendations } = require("../../services/contextualRecommendationService");
const { automaticPriority, automaticAssessmentText } = require("../../services/riskPriorityService");

const DISMISS_REASONS = ["already_addressed", "not_applicable", "duplicate", "no_measure_needed", "other"];
const PROMPT_VERSION = "risk-analysis-v2";
const generationJobs = new Map();

function evidenceForReport(account, report, workspace) {
  const assessments = (workspace.assessments || []).filter((row) => row.reportId === report.id);
  const assessmentById = new Map(assessments.map((row) => [row.id, row]));
  return storage.read("evidences")
    .filter((row) => row.accountId === account.id && (
      assessmentById.has(row.assessmentId)
      || (!row.assessmentId && row.surveyId && row.surveyId === report.surveyId)
    ))
    .sort((a, b) => String(a.collectionDate || "").localeCompare(String(b.collectionDate || "")))
    .slice(-12)
    .map((row) => ({
      id: row.id,
      type: String(row.type || "registro").slice(0, 40),
      title: redactSensitiveText(String(row.title || "").slice(0, 180)),
      date: String(row.collectionDate || "").slice(0, 10),
      workContext: redactSensitiveText(String(row.activityDescription || row.observationNotes || "").slice(0, 600)),
      factorKey: assessmentById.get(row.assessmentId)?.factor || null,
    }));
}

async function recommendationsWithSavedAnalysis(account, report, base, workspace) {
  const context = contextForReport(account.id, report);
  const evidence = evidenceForReport(account, report, workspace);
  const providerConfigured = Boolean((process.env.GROQ_API_KEY || "").trim());
  const inputHash = crypto.createHash("sha256")
    .update(JSON.stringify({ version: PROMPT_VERSION, providerConfigured, context: context?.context || null, evidence }))
    .digest("hex");
  const savedForInput = (workspace.aiRecommendations || []).filter((row) =>
    row.reportId === report.id && row.promptVersion === PROMPT_VERSION && row.inputHash === inputHash,
  );
  const savedKeys = new Set(savedForInput.map((row) => row.factorKey));
  const missing = base.filter((row) => !savedKeys.has(row.factorKey));
  const jobKey = `${account.id}:${report.id}:${inputHash}`;
  let generated = [];

  if (missing.length) {
    let job = generationJobs.get(jobKey);
    if (!job) {
      job = (async () => {
        const rows = await contextualizeRecommendations(report, missing, context, evidence);
        const rowsToSave = rows.filter((item) => ["ai", "ai-general"].includes(item.contextMethod) || !providerConfigured);
        for (const row of rowsToSave) {
          repo.transaction(account, "recommendation.generated", (data) => {
            data.aiRecommendations ||= [];
            const existing = data.aiRecommendations.find((saved) =>
              saved.reportId === report.id && saved.factorKey === row.factorKey
              && saved.promptVersion === PROMPT_VERSION && saved.inputHash === inputHash,
            );
            if (existing) return existing;
            const saved = repo.create({
              reportId: report.id,
              factorKey: row.factorKey,
              promptVersion: PROMPT_VERSION,
              inputHash,
              generatedAt: new Date().toISOString(),
              evidenceIdsUsed: row.evidenceIdsUsed || [],
              contextMethod: row.contextMethod || "base",
              summary: row.summary || row.reason,
              actionTitle: row.actionTitle || row.suggestedAction,
              actionDescription: row.actionDescription || row.suggestedAction,
              informationNeeded: row.informationNeeded || null,
              contextNote: row.contextNote || null,
            });
            data.aiRecommendations.push(saved);
            return saved;
          });
        }
        return rows;
      })();
      generationJobs.set(jobKey, job);
    }
    try { generated = await job; }
    finally { if (generationJobs.get(jobKey) === job) generationJobs.delete(jobKey); }
  }

  const latest = repo.get(account.id).aiRecommendations || [];
  const analysisByKey = new Map([
    ...savedForInput.map((row) => [row.factorKey, row]),
    ...generated.map((row) => [row.factorKey, row]),
    ...latest.filter((row) => row.reportId === report.id && row.promptVersion === PROMPT_VERSION && row.inputHash === inputHash).map((row) => [row.factorKey, row]),
  ]);
  return base.map((row) => {
    const analysis = analysisByKey.get(row.factorKey);
    return analysis ? {
      ...row,
      summary: analysis.summary || row.reason,
      actionTitle: analysis.actionTitle || row.suggestedAction,
      actionDescription: analysis.actionDescription || row.suggestedAction,
      evidenceIdsUsed: analysis.evidenceIdsUsed || [],
      informationNeeded: analysis.informationNeeded || null,
      contextMethod: analysis.contextMethod || "base",
      contextNote: analysis.contextNote || null,
      generatedAt: analysis.generatedAt || null,
    } : { ...row, summary: row.reason, actionTitle: row.suggestedAction, actionDescription: row.suggestedAction };
  });
}

module.exports = function createRouter() {
  const router = express.Router();

  router.get("/recommendations/:reportId", async (req, res) => {
    const report = reportFor(req.account, req.params.reportId);
    if (!report?.published) throw new DomainError("Relatório publicado não encontrado.", 404);
    const workspace = repo.get(req.account.id);
    const decisions = workspace.recommendations || [];
    const assessments = workspace.assessments || [];
    const generated = await recommendationsWithSavedAnalysis(req.account, report, recommendationsForReport(report), workspace);
    const rows = generated.map((recommendation) => {
      const decision = decisions.find((row) => row.reportId === report.id && row.factorKey === recommendation.factorKey) || null;
      const assessment = decision?.assessmentId
        ? assessments.find((row) => row.id === decision.assessmentId)
        : assessments.find((row) => row.reportId === report.id && row.factor === recommendation.factorKey && row.status !== "dismissed");
      return { ...recommendation, decision, assessmentId: assessment?.id || null };
    });
    res.json(rows);
  });

  router.post("/recommendations/:reportId/:factorKey/decision", (req, res) => {
    if (["viewer", "action_responsible"].includes(req.account.role)) {
      throw new DomainError("Seu perfil pode consultar, mas não decidir recomendações.", 403);
    }

    const report = reportFor(req.account, req.params.reportId);
    if (!report?.published) throw new DomainError("Relatório publicado não encontrado.", 404);
    const recommendation = recommendationsForReport(report)
      .find((row) => row.factorKey === req.params.factorKey);
    if (!recommendation) throw new DomainError("Recomendação não encontrada neste relatório.", 404);

    const choice = oneOf(req.body.choice, ["adopt", "adjust", "dismiss"], "Decisão");
    let actionText = recommendation.suggestedAction;
    let actionDescription = text(req.body.actionDescription, 700) || recommendation.suggestedAction;
    const recommendationContext = typeof req.body.recommendationContext === "string" && req.body.recommendationContext.trim()
      ? req.body.recommendationContext.trim().slice(0, 1000)
      : recommendation.reason;
    let reason = null;
    let reasonNote = "";
    if (choice === "adopt" && typeof req.body.actionText === "string" && req.body.actionText.trim()) {
      actionText = req.body.actionText.trim().slice(0, 1000);
    }
    if (choice === "adjust") {
      actionText = required(req.body.actionText, "a medida ajustada", 1000);
      actionDescription = text(req.body.actionDescription, 700) || actionText;
    }
    if (choice === "dismiss") {
      reason = oneOf(req.body.reason, DISMISS_REASONS, "Motivo do descarte");
      reasonNote = text(req.body.reasonNote, 300);
      if (reason === "other" && !reasonNote) throw new DomainError("Explique brevemente o motivo do descarte.");
    }

    const result = repo.transaction(req.account, `recommendation.${choice}`, (data) => {
      data.recommendations ||= [];
      data.assessments ||= [];
      const previous = data.recommendations.find((row) => row.reportId === report.id && row.factorKey === recommendation.factorKey);
      const sameDecision = previous?.choice === choice
        && previous?.actionText === actionText
        && previous?.actionTitle === (text(req.body.actionTitle, 120) || actionText.slice(0, 100))
        && previous?.actionDescription === actionDescription
        && previous?.reason === reason
        && previous?.reasonNote === reasonNote;
      if (sameDecision) {
        const assessment = previous.assessmentId ? data.assessments.find((row) => row.id === previous.assessmentId) : null;
        return { ...previous, assessment };
      }

      let assessment = null;
      if (choice !== "dismiss") {
        const priority = automaticPriority(recommendation);
        const generatedText = automaticAssessmentText(recommendation, priority);
        const triage = {
          triageLevel: recommendation.kind === "operational_signal"
            ? recommendation.level
            : "comparative",
          triageScore: Number.isFinite(Number(recommendation.score)) ? Number(recommendation.score) : null,
          triageReason: recommendation.reason,
          triageBasis: recommendation.basis || null,
        };
        assessment = data.assessments.find((row) =>
          row.reportId === report.id && row.factor === recommendation.factorKey && row.status !== "dismissed",
        ) || null;
        if (!assessment) {
          const fields = validateAssessment({
            reportId: report.id,
            factor: recommendation.factorKey,
            title: `Avaliar: ${recommendation.factorLabel}`.slice(0, 160),
            context: generatedText.context,
            decision: generatedText.decision,
            severity: null,
            probability: null,
            classification: priority.classification,
            status: "evaluated",
            recommendedAction: actionText,
            recommendedActionTitle: text(req.body.actionTitle, 120) || actionText.slice(0, 100),
            recommendedActionDescription: actionDescription,
          }, report);
          assessment = repo.create({ ...fields, ...triage, ...priority, autoEvaluated: true });
          data.assessments.push(assessment);
        } else {
          const preserveTechnicalReview = assessment.severity != null || assessment.probability != null;
          repo.update(assessment, {
            recommendedAction: actionText,
            recommendedActionTitle: text(req.body.actionTitle, 120) || actionText.slice(0, 100),
            recommendedActionDescription: actionDescription,
            ...(preserveTechnicalReview ? {} : {
              context: generatedText.context,
              decision: generatedText.decision,
              severity: null,
              probability: null,
              classification: priority.classification,
              status: 'evaluated',
              ...priority,
              autoEvaluated: true,
            }),
            ...triage,
          }, assessment.version);
        }
      }

      const historyEntry = {
        choice,
        actionText: choice === "dismiss" ? null : actionText,
        actionTitle: choice === "dismiss" ? null : (text(req.body.actionTitle, 120) || actionText.slice(0, 100)),
        actionDescription: choice === "dismiss" ? null : actionDescription,
        reason,
        reasonNote,
        recommendationContext,
        actorId: req.account.userId || req.account.id,
        actor: req.account.name || "Responsável",
        decidedAt: new Date().toISOString(),
      };
      const fields = {
        reportId: report.id,
        factorKey: recommendation.factorKey,
        factorLabel: recommendation.factorLabel,
        choice,
        actionText: choice === "dismiss" ? null : actionText,
        actionTitle: choice === "dismiss" ? null : (text(req.body.actionTitle, 120) || actionText.slice(0, 100)),
        actionDescription: choice === "dismiss" ? null : actionDescription,
        reason,
        reasonNote,
        assessmentId: assessment?.id || null,
        history: [...(previous?.history || []), historyEntry],
      };

      data.riskSignals ||= [];
      const signal = data.riskSignals.find((row) => row.reportId === report.id && row.factorKey === recommendation.factorKey);
      if (signal) {
        signal.status = choice === "dismiss" ? "dismissed" : "approved";
        signal.decidedAt = historyEntry.decidedAt;
        signal.decidedBy = historyEntry.actorId;
        signal.assessmentId = assessment?.id || null;
      }

      if (previous) return repo.update(previous, fields, previous.version);
      const created = repo.create(fields);
      data.recommendations.push(created);
      return created;
    });

    res.json({ decision: result, assessment: result.assessment || (result.assessmentId ? repo.get(req.account.id).assessments.find((row) => row.id === result.assessmentId) : null) });
  });

  return router;
};
