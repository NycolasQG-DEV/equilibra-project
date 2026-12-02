const express = require("express");
const { repo } = require("./context");
const actionService = require("../../services/actionService");
const notificationService = require("../../services/notificationService");

function flushNotificationsAsync() {
  notificationService.dispatchQueuedNotifications().catch(() => {});
}

module.exports = function createRouter() {
  const router = express.Router();

  router.post("/actions", (req, res) => {
    const created = repo.transaction(req.account, "action.created", (data) =>
      actionService.createAction(req.account, data, req.body),
    );
    flushNotificationsAsync();
    res.status(201).json(created);
  });

  router.put("/actions/:id", (req, res) => {
    const updated = repo.transaction(req.account, "action.updated", (data) =>
      actionService.updateAction(req.account, data, req.params.id, req.body),
    );
    flushNotificationsAsync();
    res.json(updated);
  });

  router.post("/actions/:id/start", (req, res) =>
    res.json(
      repo.transaction(req.account, "action.started", (data) =>
        actionService.startAction(req.account, data, req.params.id, req.body.version),
      ),
    ),
  );

  router.post("/actions/:id/implementation", (req, res) =>
    res.json(
      repo.transaction(req.account, "action.implementation_recorded", (data) =>
        actionService.recordImplementation(req.account, data, req.params.id, req.body),
      ),
    ),
  );

  router.post("/actions/:id/evidence", (req, res) =>
    res.status(201).json(
      repo.transaction(req.account, "action.evidence_added", (data) =>
        actionService.addEvidence(req.account, data, req.params.id, req.body),
      ),
    ),
  );

  router.post("/actions/:id/measurement", (req, res) => {
    const linked = repo.transaction(req.account, "action.measurement_linked", (data) =>
      actionService.linkMeasurement(
        req.account,
        data,
        req.params.id,
        req.body.reportId,
        req.body.version,
      ),
    );
    flushNotificationsAsync();
    res.json(linked);
  });

  return router;
};
