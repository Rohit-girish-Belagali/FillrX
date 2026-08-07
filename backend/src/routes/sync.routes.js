const { Router } = require('express');
const { requireAuth } = require('../middleware/auth');
const controller = require('../controllers/sync.controller');

const router = Router();
router.get('/', requireAuth, controller.pull);

module.exports = router;
