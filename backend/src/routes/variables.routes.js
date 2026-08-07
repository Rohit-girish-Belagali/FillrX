const { Router } = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/variables.controller');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');

const router = Router();
router.use(requireAuth);

const nameRule = body('name')
  .isString()
  .trim()
  .isLength({ min: 1, max: 100 })
  .matches(/^[a-zA-Z0-9_ ]+$/)
  .withMessage('Variable name may only contain letters, numbers, spaces and underscores');

router.get('/', controller.list);
router.post(
  '/',
  [nameRule, body('value').isString().trim().isLength({ min: 1, max: 1000 })],
  validate,
  controller.create
);
router.put(
  '/:id',
  [
    param('id').isInt(),
    body('name').optional().isString().trim().isLength({ min: 1, max: 100 }),
    body('value').optional().isString().trim().isLength({ min: 1, max: 1000 }),
  ],
  validate,
  controller.update
);
router.delete('/:id', [param('id').isInt()], validate, controller.remove);

module.exports = router;
