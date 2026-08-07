const { Router } = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/questions.controller');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');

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

router.get('/', controller.list);
router.post('/', questionRules, validate, controller.create);
router.put('/:id', [param('id').isInt(), ...updateRules], validate, controller.update);
router.delete('/:id', [param('id').isInt()], validate, controller.remove);

module.exports = router;
