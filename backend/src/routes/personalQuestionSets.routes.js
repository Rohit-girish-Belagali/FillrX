const { Router } = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/personalQuestionSets.controller');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');

const router = Router();
router.use(requireAuth);

const nameRule = body('name').isString().trim().isLength({ min: 1, max: 150 });

router.get('/', controller.list);
router.post('/', [nameRule], validate, controller.create);
router.put('/:id', [param('id').isInt(), nameRule], validate, controller.update);
router.delete('/:id', [param('id').isInt()], validate, controller.remove);

module.exports = router;
