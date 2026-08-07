const { Router } = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/publicQuestions.controller');
const validate = require('../middleware/validate');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = Router();
router.use(requireAuth);

const questionRules = [
  body('question').isString().trim().isLength({ min: 1, max: 500 }),
  body('answer').isString().trim().isLength({ min: 1, max: 5000 }),
  body('answerType').optional().isIn(['text', 'fill_blank']),
  body('setId').optional({ nullable: true }).isInt(),
];

const updateRules = [
  body('question').optional().isString().trim().isLength({ min: 1, max: 500 }),
  body('answer').optional().isString().trim().isLength({ min: 1, max: 5000 }),
  body('answerType').optional().isIn(['text', 'fill_blank']),
  body('setId').optional({ nullable: true }).isInt(),
];

// Readable by any authenticated user (extension + dashboard); writes are admin-only.
router.get('/', controller.list);
router.post('/', requireAdmin, questionRules, validate, controller.create);
router.put('/:id', requireAdmin, [param('id').isInt(), ...updateRules], validate, controller.update);
router.delete('/:id', requireAdmin, [param('id').isInt()], validate, controller.remove);
router.post('/:id/copy', [param('id').isInt()], validate, controller.copy);

module.exports = router;
