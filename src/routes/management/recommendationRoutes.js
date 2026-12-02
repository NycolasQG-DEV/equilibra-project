const express = require("express");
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
const { contextForReport } = require("../../services/organizationContextService");
const { contextualizeRecommendations } = require("../../services/contextualRecommendationService");

const DISMISS_REASONS = ["already_addressed", "not_applicable", "duplicate", "no_measure_needed", "other"];

module.exports = function createRouter() {
  const router = express.Router();

  router.get("/recommendations/:reportId", async (req, res) => {
    const report = reportFor(req.account, req.params.reportId);
    if (!report?.published) throw new DomainError("Relatório publicado não encontrado.", 404);
    const workspace = repo.get(req.account.id);
    const decisions = workspace.recommendations || [];
    const assessments = workspace.assessments || [];
    const context = contextForReport(req.account.id, report);
    const generated = await contextualizeRecommendations(report, recommendationsForReport(report), context);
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
    const recommendationContext = typeof req.body.recommendationContext === "string" && req.body.recommendationContext.trim()
      ? req.body.recommendationContext.trim().slice(0, 1000)
      : recommendation.reason;
    let reason = null;
    let reasonNote = "";
    if (choice === "adopt" && typeof req.body.actionText === "string" && req.body.actionText.trim()) {
      actionText = req.body.actionText.trim().slice(0, 1000);
    }
    if (choice === "adjust") actionText = required(req.body.actionText, "a medida ajustada", 1000);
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
        && previous?.reason === reason
        && previous?.reasonNote === reasonNote;
      if (sameDecision) {
        const assessment = previous.assessmentId ? data.assessments.find((row) => row.id === previous.assessmentId) : null;
        return { ...previous, assessment };
      }

      let assessment = null;
      if (choice !== "dismiss") {
        assessment = data.assessments.find((row) =>
          row.reportId === report.id && row.factor === recommendation.factorKey && row.status !== "dismissed",
        ) || null;
        if (!assessment) {
          const fields = validateAssessment({
            reportId: report.id,
            factor: recommendation.factorKey,
            title: `Avaliar: ${recommendation.factorLabel}`.slice(0, 160),
            context: recommendationContext,
            severity: null,
            probability: null,
            classification: "pending",
            status: "investigating",
            recommendedAction: actionText,
          }, report);
          assessment = repo.create(fields);
          data.assessments.push(assessment);
        } else if (choice === "adjust" || !assessment.recommendedAction) {
          repo.update(assessment, { recommendedAction: actionText, context: recommendationContext }, assessment.version);
        }
      }

      const historyEntry = {
        choice,
        actionText: choice === "dismiss" ? null : actionText,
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
        reason,
        reasonNote,
        assessmentId: assessment?.id || null,
        history: [...(previous?.history || []), historyEntry],
      };

      if (previous) return repo.update(previous, fields, previous.version);
      const created = repo.create(fields);
      data.recommendations.push(created);
      return created;
    });

    res.json({ decision: result, assessment: result.assessment || (result.assessmentId ? repo.get(req.account.id).assessments.find((row) => row.id === result.assessmentId) : null) });
  });

  return router;
};
