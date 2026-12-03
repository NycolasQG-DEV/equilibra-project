const express = require("express");
const repo = require("../repositories/managementRepository");
const storage = require("../config/equilibraStorage");
const { DomainError, required, text, dateOnly } = require("../domain/workflow");
const { compareReports } = require("../domain/analysis");
const { reportFor, ownerOnly } = require("./management/context");
function createRouter(protectedRoute) {
  const router = express.Router();
  router.use(protectedRoute);
  router.use(require("./management/assessmentRoutes")());
  router.use(require("./management/recommendationRoutes")());
  router.use(require("./management/actionRoutes")());
  router.use(require("./management/teamRoutes")());
  router.get("/retention", (req, res) => {
    ownerOnly(req);
    res.json(require("../services/retentionService").preview(req.account.id));
  });
  router.put("/retention", (req, res) => {
    ownerOnly(req);
    const months = Number(req.body.months);
    if (!Number.isInteger(months) || months < 0 || months > 60)
      throw new DomainError(
        "Escolha retenção entre 1 e 60 meses, ou 0 para desativar.",
      );
    repo.transaction(req.account, "privacy.retention_configured", (data) => {
      data.retentionMonths = months;
      return { id: data.id };
    });
    res.json(require("../services/retentionService").preview(req.account.id));
  });
  router.post("/retention/purge", (req, res) => {
    ownerOnly(req);
    if (req.body.confirmation !== "PURGAR")
      throw new DomainError("Confirme digitando PURGAR.");
    res.json(require("../services/retentionService").purge(req.account));
  });
  router.post("/account/password", (req, res) => {
    const password = require("../services/passwordService");
    password.validate(req.body.password);
    const accounts = storage.read("accounts"),
      actor = accounts.find((row) => row.id === req.account.userId);
    if (!password.verify(req.body.currentPassword, actor?.passwordHash))
      throw new DomainError("Senha atual incorreta.");
    actor.passwordHash = password.derive(req.body.password);
    storage.writeMany({
      accounts,
      sessions: storage
        .read("sessions")
        .filter((row) => row.accountId !== actor.id),
    });
    repo.transaction(req.account, "account.password_changed", () => ({
      id: actor.id,
    }));
    res.status(204).end();
  });
  router.get("/workspace", (req, res) => {
    require('../services/reportLifecycleService').ensureReports(req.account.id);
    const data = repo.get(req.account.id);
    const assignedOnly = req.account.role === "action_responsible";
    const allAccounts = storage.read("accounts");
    const enrichAction = (row) => {
      const linkedAccount = row.ownerUserId
        ? allAccounts.find((acc) => acc.id === row.ownerUserId)
        : null;
      const ownerActive = row.ownerUserId
        ? Boolean(linkedAccount && !linkedAccount.disabled)
        : true;
      return { ...row, ownerActive };
    };
    const visibleActions = (assignedOnly
      ? data.actions.filter((row) => row.ownerUserId === req.account.userId)
      : data.actions).map(enrichAction);
    const visibleAssessmentIds = new Set(visibleActions.map((row) => row.assessmentId));
    const today = require("../domain/dates").today();
    const terminal = ["effective", "ineffective", "cancelled"];
    const account = allAccounts.find((a) => a.id === req.account.id);
    const actorId = req.account.userId || req.account.id;
    const readKeys = new Set((data.inboxRead || []).filter((item) => item.userId === actorId).map((item) => item.key));
    const automation = require("../services/actionAutomationService");
    const visibleNotifications = (data.notifications || [])
      .filter((n) => (assignedOnly ? n.userId === req.account.userId : true))
      .slice(-40)
      .reverse();
    res.json({
      assessments: assignedOnly ? data.assessments.filter((row) => visibleAssessmentIds.has(row.id)).map((row) => ({ id: row.id, title: row.title, factor: row.factor, groupExposed: row.groupExposed, hazard: row.hazard, consequence: row.consequence, context: row.context, status: row.status })) : data.assessments,
      riskSignals: assignedOnly ? [] : (data.riskSignals || []).filter((row) => row.status === 'pending').map((row) => ({
        ...row,
        isNew: !readKeys.has(`risk:${row.reportId}:${row.factorKey}`),
      })).sort((a, b) => b.urgencyRank - a.urgencyRank || String(a.createdAt).localeCompare(String(b.createdAt))),
      actions: visibleActions,
      schedules: assignedOnly ? [] : data.schedules,
      audit: assignedOnly ? [] : data.audit.slice(-100).reverse(),
      notifications: visibleNotifications,
      reminderSettings: assignedOnly ? null : automation.getReminderSettings(data),
      automationSettings: assignedOnly ? null : { observationOnly: Boolean(data.automationSettings?.observationOnly) },
      onboardingContext: account?.onboardingContext || null,
      workflow: {
        actionTransitions: require("../domain/workflow").TRANSITIONS,
      },
      summary: {
        investigating: (assignedOnly ? [] : data.assessments).filter(
          (row) => row.status === "investigating",
        ).length,
        overdue: visibleActions.filter(
          (row) =>
            !terminal.includes(row.status) &&
            row.status !== "implemented" &&
            row.dueDate < today,
        ).length,
        reviewDue: visibleActions.filter(
          (row) => row.status === "implemented" && row.reviewDate <= today,
        ).length,
        activeActions: visibleActions.filter(
          (row) => !terminal.includes(row.status),
        ).length,
      },
    });
  });
  router.get("/inbox", (req, res) => {
    require("./shared/surveyHelpers").closeExpired(req.account.id, req);
    require('../services/reportLifecycleService').ensureReports(req.account.id);
    const data = repo.get(req.account.id);
    const actorId = req.account.userId || req.account.id;
    const seen = new Set((data.inboxRead || [])
      .filter((item) => item.userId === actorId)
      .map((item) => item.key));
    const surveys = storage.read("surveys")
      .filter((item) => item.accountId === req.account.id && item.status === "closed" && item.closedAt)
      .sort((a, b) => String(b.closedAt).localeCompare(String(a.closedAt)))
      .slice(0, 10);
    const reports = storage.read("reports")
      .filter((item) => item.accountId === req.account.id && item.published)
      .sort((a, b) => String(b.closedAt || b.generatedAt).localeCompare(String(a.closedAt || a.generatedAt)))
      .slice(0, 10);
    const signals = (data.riskSignals || []).filter((signal) => signal.status === 'pending');
    const riskEvents = (data.inboxEvents || []).filter((event) => event.category === 'riscos');
    const items = [
      ...surveys.map((survey) => ({
        key: `survey:${survey.id}`,
        category: "pesquisas",
        title: "Pesquisa encerrada",
        message: survey.title,
        targetId: survey.id,
        createdAt: survey.closedAt,
      })),
      ...reports.map((report) => ({
        key: `report:${report.id}`,
        category: "resultados",
        title: "Resultado disponível",
        message: report.title || report.cycle || "Novo resultado de pesquisa",
        targetId: report.id,
        createdAt: report.closedAt || report.generatedAt,
      })),
      ...signals.map((signal) => ({
        key: `risk:${signal.reportId}:${signal.factorKey}`,
        category: "riscos",
        title: "Novo sinal para revisar",
        message: signal.factorLabel,
        targetId: signal.reportId,
        createdAt: signal.createdAt,
      })),
      ...riskEvents.map((event) => ({
        key: event.key,
        category: 'riscos',
        title: event.title,
        message: event.message,
        targetId: event.targetId,
        createdAt: event.createdAt,
      })),
    ].filter((item) => !seen.has(item.key));
    res.json({
      counts: {
        pesquisas: items.filter((item) => item.category === "pesquisas").length,
        resultados: items.filter((item) => item.category === "resultados").length,
        riscos: items.filter((item) => item.category === "riscos").length,
      },
    });
  });
  router.post("/inbox/read", (req, res) => {
    const category = req.body.category;
    if (!["pesquisas", "resultados", "riscos"].includes(category))
      throw new DomainError("Categoria de aviso inválida.");
    const data = repo.get(req.account.id);
    const actorId = req.account.userId || req.account.id;
    const seen = new Set((data.inboxRead || [])
      .filter((item) => item.userId === actorId)
      .map((item) => item.key));
    const surveys = storage.read("surveys").filter((item) => item.accountId === req.account.id && item.status === "closed" && item.closedAt);
    const reports = storage.read("reports").filter((item) => item.accountId === req.account.id && item.published);
    const availableKeys = category === "pesquisas"
      ? surveys.map((item) => `survey:${item.id}`)
      : category === "resultados"
        ? reports.map((item) => `report:${item.id}`)
        : [
          ...(data.riskSignals || []).filter((item) => item.status === 'pending').map((item) => `risk:${item.reportId}:${item.factorKey}`),
          ...(data.inboxEvents || []).filter((item) => item.category === 'riscos').map((item) => item.key),
        ];
    const requestedKeys = Array.isArray(req.body.keys) ? req.body.keys.filter((key) => typeof key === 'string') : null;
    const riskId = typeof req.body.riskId === 'string' ? req.body.riskId : null;
    const relatedEventKeys = category === 'riscos' && riskId
      ? (data.inboxEvents || []).filter((item) => item.category === 'riscos' && item.targetId === riskId).map((item) => item.key)
      : [];
    const keys = riskId
      ? availableKeys.filter((key) => relatedEventKeys.includes(key))
      : requestedKeys
        ? availableKeys.filter((key) => requestedKeys.includes(key))
        : availableKeys;
    const unreadKeys = keys.filter((key) => !seen.has(key));
    if (unreadKeys.length) {
      repo.transaction(req.account, "inbox.read", (workspace) => {
        workspace.inboxRead ||= [];
        for (const key of unreadKeys) {
          if (!workspace.inboxRead.some((item) => item.userId === actorId && item.key === key)) {
            workspace.inboxRead.push({ userId: actorId, key, readAt: new Date().toISOString() });
          }
        }
        return { id: category, keys: unreadKeys };
      });
    }
    res.status(204).end();
  });
  router.get("/reminders/settings", (req, res) => {
    const data = repo.get(req.account.id);
    const automation = require("../services/actionAutomationService");
    res.json({
      reminderSettings: automation.getReminderSettings(data),
      automationSettings: { observationOnly: Boolean(data.automationSettings?.observationOnly) },
    });
  });
  router.put("/reminders/settings", (req, res) => {
    ownerOnly(req);
    const enabled = req.body.enabled !== false;
    const daysBeforeDue = Number(req.body.daysBeforeDue ?? 1);
    const overdueIntervalDays = Number(req.body.overdueIntervalDays ?? 7);
    if (!Number.isInteger(daysBeforeDue) || daysBeforeDue < 0 || daysBeforeDue > 14) {
      throw new DomainError("Informe dias antes do vencimento entre 0 e 14.");
    }
    if (!Number.isInteger(overdueIntervalDays) || overdueIntervalDays < 1 || overdueIntervalDays > 30) {
      throw new DomainError("Informe intervalo de lembrete de atraso entre 1 e 30 dias.");
    }
    const observationOnly = req.body.observationOnly === true;
    const updated = repo.transaction(req.account, "automation.settings_updated", (data) => {
      data.reminderSettings = { enabled, daysBeforeDue, overdueIntervalDays };
      data.automationSettings = { observationOnly };
      return {
        id: data.id,
        reminderSettings: data.reminderSettings,
        automationSettings: data.automationSettings,
      };
    });
    res.json(updated);
  });
  router.post("/notifications/:id/retry", async (req, res, next) => {
    try {
      ownerOnly(req);
      const updated = repo.transaction(req.account, "notification.retry_requested", (data) => {
        const job = (data.notifications || []).find((item) => item.id === req.params.id);
        if (!job) throw new DomainError("Notificação não encontrada.", 404);
        if (!["failed", "unknown", "queued"].includes(job.status)) {
          throw new DomainError("Somente envios com falha ou pendentes podem ser reenviados.", 409);
        }
        job.status = "queued";
        job.attempts = Math.min(job.attempts || 0, 2);
        job.nextAttemptAt = Date.now();
        job.lastError = null;
        return job;
      });
      await require("../services/notificationService").dispatchQueuedNotifications();
      const refreshed = (repo.get(req.account.id).notifications || []).find((item) => item.id === updated.id);
      res.json(refreshed || updated);
    } catch (err) {
      next(err);
    }
  });
  router.get("/compare", (req, res) =>
    res.json(
      compareReports(
        reportFor(req.account, req.query.current),
        reportFor(req.account, req.query.previous),
      ),
    ),
  );
  router.post("/schedules", (req, res) =>
    res.status(201).json(
      repo.transaction(req.account, "schedule.created", (data) => {
        const survey = storage
          .read("surveys")
          .find(
            (row) =>
              row.accountId === req.account.id &&
              row.id === req.body.surveyId &&
              row.status === "closed",
          );
        if (!survey)
          throw new DomainError(
            "Selecione uma pesquisa encerrada como referência.",
          );
        const row = repo.create({
          surveyId: survey.id,
          title: required(req.body.title, "o título", 160),
          nextDate: dateOnly(req.body.nextDate, "a próxima data"),
          intervalMonths: Number(req.body.intervalMonths),
          enabled: true,
        });
        if (![1, 3, 6, 12].includes(row.intervalMonths))
          throw new DomainError("Escolha uma frequência válida.");
        if (
          data.schedules.some(
            (item) =>
              item.enabled &&
              item.surveyId === row.surveyId &&
              item.intervalMonths === row.intervalMonths,
          )
        )
          throw new DomainError(
            "Já existe um agendamento ativo dessa pesquisa com essa frequência.",
            409,
          );
        data.schedules.push(row);
        return row;
      }),
    ),
  );
  router.delete("/schedules/:id", (req, res) => {
    repo.transaction(req.account, "schedule.disabled", (data) => {
      const row = repo.find(data.schedules, req.params.id);
      row.enabled = false;
      return row;
    });
    res.status(204).end();
  });
  router.get("/dossier", async (req, res, next) => {
    try {
      const { buildDossierData, generateDossierPdf } = require("../services/dossierService");
      const dossierData = buildDossierData(req.account);
      if (req.query.format === "pdf") {
        const pdfBuffer = await generateDossierPdf(dossierData);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="equilibra-dossie-pgr-${dossierData.snapshotHash}.pdf"`,
        );
        return res.send(pdfBuffer);
      }
      res.json(dossierData);
    } catch (err) {
      next(err);
    }
  });
  router.get("/measures", (_req, res) => {
    const { getAllMeasures } = require("../domain/measuresCatalog");
    res.json(getAllMeasures());
  });
  router.post("/ai-analysis", async (req, res, next) => {
    try {
      const { generateFactorAnalysis } = require("../services/aiOrchestratorService");
      const { factorKey, factorLabel, score, previousScore, groupName, contextDescription } = req.body;
      if (!factorKey) {
        return res.status(400).json({ error: "Informe a chave do fator (factorKey)." });
      }
      const analysis = await generateFactorAnalysis({
        factorKey,
        factorLabel,
        score,
        previousScore,
        groupName,
        contextDescription,
      });
      res.json(analysis);
    } catch (err) {
      next(err);
    }
  });
  router.use((error, _req, res, _next) => {
    if (error instanceof DomainError)
      return res.status(error.status).json({ error: error.message });
    console.error("Falha no módulo de gestão:", error.name);
    res.status(500).json({ error: "Não foi possível concluir esta operação." });
  });
  return router;
}
module.exports = {
  createRouter,
};
