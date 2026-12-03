class DomainError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const text = (value, limit = 2000) =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";
function required(value, label, limit) {
  const result = text(value, limit);
  if (!result) throw new DomainError(`Informe ${label}.`);
  return result;
}
function dateOnly(value, label) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value || "") ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new DomainError(`Informe ${label} válida.`);
  return value;
}
function oneOf(value, values, label) {
  if (!values.includes(value)) throw new DomainError(`${label} inválido.`);
  return value;
}
function validateAssessment(input, report) {
  if (!report?.published)
    throw new DomainError("Selecione um resultado publicado.");
  if (!report.result.some((row) => row.key === input.factor))
    throw new DomainError("Fator não pertence ao resultado.");
  const status = oneOf(
    input.status || "investigating",
    ["investigating", "evaluated", "controlled", "dismissed", "resolved"],
    "Estado",
  );
  const context = text(input.context),
    decision = text(input.decision);
  if (!['investigating', 'resolved'].includes(status) && (!context || !decision))
    throw new DomainError(
      "Registre contexto e decisão para concluir a avaliação.",
    );
  const severity = input.severity != null ? Number(input.severity) : null;
  const probability = input.probability != null ? Number(input.probability) : null;
  if (severity != null && (!Number.isInteger(severity) || severity < 1 || severity > 5))
    throw new DomainError("Severidade deve ser um valor inteiro entre 1 e 5.");
  if (probability != null && (!Number.isInteger(probability) || probability < 1 || probability > 5))
    throw new DomainError("Probabilidade deve ser um valor inteiro entre 1 e 5.");
  const computedScore = severity && probability ? severity * probability : null;
  const riskScore = computedScore;
  const computedLevel = riskScore == null
    ? null
    : riskScore <= 4
      ? 'baixo'
      : riskScore <= 9
        ? 'medio'
        : riskScore <= 15
          ? 'alto'
          : 'critico';
  return {
    reportId: report.id,
    factor: input.factor,
    title: required(input.title, "o título", 160),
    context,
    existingMeasures: text(input.existingMeasures),
    decision,
    status,
    classification: oneOf(
      input.classification || "pending",
      ["pending", "low", "medium", "high"],
      "Prioridade técnica",
    ),
    // Campos da matriz 5×5 (severidade × probabilidade)
    severity,
    probability,
    riskScore,
    riskLevel: computedLevel,
    // Campos de caracterização do perigo
    groupExposed: text(input.groupExposed, 300) || null,
    hazard: text(input.hazard, 300) || null,
    consequence: text(input.consequence, 300) || null,
    recommendedAction: text(input.recommendedAction, 1000) || null,
    recommendedActionTitle: text(input.recommendedActionTitle, 120) || null,
    recommendedActionDescription: text(input.recommendedActionDescription, 700) || null,
  };
}
const ACTION_STATES = [
  "planned",
  "in_progress",
  "implemented",
  "effective",
  "ineffective",
  "cancelled",
];
const TRANSITIONS = {
  planned: ["planned", "in_progress", "cancelled"],
  in_progress: ["in_progress", "implemented", "cancelled"],
  implemented: ["implemented", "effective", "ineffective", "in_progress"],
  effective: ["effective"],
  ineffective: ["ineffective", "in_progress"],
  cancelled: ["cancelled"],
};
function validateAction(input, assessment, previous) {
  if (!['evaluated', 'resolved'].includes(assessment?.status))
    throw new DomainError(
      "Conclua a avaliação do achado antes de planejar a ação.",
    );
  const status = oneOf(input.status || "planned", ACTION_STATES, "Estado");
  if (!previous && status !== "planned")
    throw new DomainError("Uma ação começa como planejada.");
  if (previous && !TRANSITIONS[previous.status].includes(status))
    throw new DomainError("Transição de ação não permitida.");
  const dueDate = dateOnly(input.dueDate, "uma data de execução");
  const reviewDate = dateOnly(input.reviewDate, "uma data de revisão");
  if (reviewDate < dueDate)
    throw new DomainError(
      "A revisão não pode ocorrer antes do prazo de execução.",
    );
  // Regra NR-1 subitem 1.5.4.4.6: Revisão bienal de riscos e eficácia (máximo 2 anos)
  const maxBiennialDate = new Date();
  maxBiennialDate.setFullYear(maxBiennialDate.getFullYear() + 2);
  const maxBiennialStr = maxBiennialDate.toISOString().slice(0, 10);
  if (reviewDate > maxBiennialStr) {
    throw new DomainError(
      "O prazo de revisão não pode exceder o limite bienal de 2 anos (NR-1 subitem 1.5.4.4.6).",
    );
  }
  const review = text(input.review);
  let implementationRecord = input.implementationRecord || previous?.implementationRecord || null;
  const legacyExecutionRecord = previous?.evidence?.some((item) => text(item.description));
  if (!implementationRecord && status === "implemented" && legacyExecutionRecord) {
    const legacy = previous.evidence.find((item) => text(item.description));
    implementationRecord = {
      description: legacy.description,
      completedAt: (legacy.createdAt || previous.updatedAt || previous.createdAt || new Date().toISOString()).slice(0, 10),
      actor: legacy.actor || null,
    };
  }
  if (status === "implemented" && !legacyExecutionRecord) {
    const description = text(implementationRecord?.description, 1000);
    const completedAt = implementationRecord?.completedAt;
    let validCompletedAt = false;
    try {
      dateOnly(completedAt, "a data da execução");
      validCompletedAt = completedAt <= require("./dates").today();
    } catch { /* handled by the validation message below */ }
    if (!description || !validCompletedAt)
      throw new DomainError("Registre a execução (data e descrição ou evidência) antes de concluir a implantação.");
  }
  if (["effective", "ineffective"].includes(status) && !review && !previous?.reviewOutcome)
    throw new DomainError("Registre o resultado da revisão ou vincule a comparação automática.");
  if (
    ["effective", "ineffective"].includes(status) &&
    reviewDate > require("./dates").today()
  )
    throw new DomainError(
      "Aguarde a data de revisão ou ajuste o prazo com justificativa.",
    );
  return {
    assessmentId: assessment.id,
    title: required(input.title, "o título", 160),
    description: text(input.description),
    owner: required(input.owner, "o responsável", 120),
    ownerUserId: text(input.ownerUserId, 80) || previous?.ownerUserId || null,
    dueDate,
    reviewDate,
    successCriteria: required(input.successCriteria, "o critério de eficácia"),
    successThreshold: Number.isFinite(Number(input.successThreshold ?? previous?.successThreshold ?? 0.3))
      ? Math.min(1, Math.max(0.1, Number(input.successThreshold ?? previous?.successThreshold ?? 0.3)))
      : 0.3,
    priority: oneOf(
      input.priority || "medium",
      ["low", "medium", "high"],
      "Prioridade",
    ),
    status,
    review,
    implementationRecord: implementationRecord ? {
      description: text(implementationRecord.description, 1000),
      completedAt: implementationRecord.completedAt,
      actor: implementationRecord.actor || previous?.implementationRecord?.actor || null,
      recordedAt: implementationRecord.recordedAt || previous?.implementationRecord?.recordedAt || null,
    } : null,
    instructions: text(input.instructions ?? previous?.instructions, 1000),
    evaluationMode: oneOf(
      input.evaluationMode || previous?.evaluationMode || "automatic_threshold",
      ["automatic_threshold", "technical_review"],
      "Modo de avaliação",
    ),
    hierarchy: input.hierarchy || previous?.hierarchy || "organizacional",
    reviewOutcome: input.reviewOutcome || previous?.reviewOutcome || null,
  };
}
module.exports = {
  DomainError,
  text,
  required,
  dateOnly,
  oneOf,
  validateAssessment,
  validateAction,
  ACTION_STATES,
  TRANSITIONS,
};
