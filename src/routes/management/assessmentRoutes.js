const express = require("express");
const {
  repo,
  validateAssessment,
  DomainError,
  reportFor,
} = require("./context");
module.exports = function createRouter() {
  const router = express.Router();
  router.post("/assessments", (req, res) => {
    const fields = validateAssessment(
      req.body,
      reportFor(req.account, req.body.reportId),
    );
    if (fields.status === "controlled") {
      throw new DomainError("Um achado não pode iniciar como risco controlado.", 400);
    }
    const result = repo.transaction(
      req.account,
      "assessment.created",
      (data) => {
        if (
          data.assessments.some(
            (row) =>
              row.reportId === fields.reportId &&
              row.factor === fields.factor &&
              row.status !== "dismissed",
          )
        )
          throw new DomainError(
            "Já existe uma avaliação ativa desse fator neste ciclo.",
            409,
          );
        const row = repo.create(fields);
        data.assessments.push(row);
        return row;
      },
    );
    res.status(201).json(result);
  });
  router.put("/assessments/:id", (req, res) =>
    res.json(
      repo.transaction(req.account, "assessment.updated", (data) => {
        const row = repo.find(data.assessments, req.params.id);
        const fields = validateAssessment(
          { ...req.body, reportId: row.reportId, factor: row.factor },
          reportFor(req.account, row.reportId),
        );
        const linkedActions = data.actions.filter(
          (action) => action.assessmentId === row.id,
        );
        if (
          !["evaluated", "controlled", "resolved"].includes(fields.status) &&
          linkedActions.length > 0
        ) {
          throw new DomainError(
            "Avaliação vinculada a ações precisa permanecer avaliada ou controlada.",
            409,
          );
        }
        if (fields.status === "controlled") {
          const hasEffectiveEvidence = linkedActions.some(
            (action) =>
              action.status === "effective" &&
              (action.reviewOutcome?.outcome === "improved" ||
                Boolean(action.review) ||
                (action.evidence && action.evidence.length > 0)),
          );
          const hasOpenMeasures = linkedActions.some((action) =>
            ["planned", "in_progress", "implemented"].includes(action.status),
          );
          if (!hasEffectiveEvidence || hasOpenMeasures) {
            throw new DomainError(
              "Para marcar o risco como controlado, conclua uma medida vinculada como eficaz com evidência ou resultado compatível e sem medidas em aberto.",
              409,
            );
          }
        }
        return repo.update(row, {
          ...fields,
          triageLevel: row.triageLevel || null,
          triageScore: row.triageScore ?? null,
          triageReason: row.triageReason || null,
          triageBasis: row.triageBasis || null,
        }, req.body.version);
      }),
    ),
  );
  return router;
};
