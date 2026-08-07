const { Router } = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiters');

const router = Router();

const credentialRules = [
  body('email')
    .isEmail()
    .withMessage('A valid email is required')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters'),
];

router.post('/register', authLimiter, credentialRules, validate, controller.register);
router.post('/login', authLimiter, credentialRules, validate, controller.login);
router.get('/me', requireAuth, controller.me);

module.exports = router;
