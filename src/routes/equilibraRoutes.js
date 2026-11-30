const express = require('express');
const { protectedRoute } = require('./shared/authContext');

const router = express.Router();

router.use(require('./authRoutes'));
router.use(require('./organizationRoutes'));
router.use(require('./memberRoutes'));
router.use(require('./groupRoutes'));
router.use(require('./metaRoutes'));
router.use(require('./surveyRoutes'));
router.use(require('./reportRoutes'));
router.use(require('./respondRoutes'));

router.protectedRoute = protectedRoute;
module.exports = router;
