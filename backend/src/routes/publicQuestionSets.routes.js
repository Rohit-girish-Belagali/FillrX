const { Router } = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/publicQuestionSets.controller');
const validate = require('../middleware/validate');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = Router();
router.use(requireAuth);

const nameRule = body('name').isString().trim().isLength({ min: 1, max: 150 });

router.get('/', controller.list);
router.post('/', requireAdmin, [nameRule], validate, controller.create);
router.put('/:id', requireAdmin, [param('id').isInt(), nameRule], validate, controller.update);
router.delete('/:id', requireAdmin, [param('id').isInt()], validate, controller.remove);
router.post('/:id/copy', [param('id').isInt()], validate, controller.copy);

module.exports = router;
