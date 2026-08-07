const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const logger = require('./utils/logger');
const { apiLimiter } = require('./middleware/rateLimiters');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const questionsRoutes = require('./routes/questions.routes');
const publicQuestionsRoutes = require('./routes/publicQuestions.routes');
const personalQuestionSetsRoutes = require('./routes/personalQuestionSets.routes');
const publicQuestionSetsRoutes = require('./routes/publicQuestionSets.routes');
const variablesRoutes = require('./routes/variables.routes');
const syncRoutes = require('./routes/sync.routes');
const healthRoutes = require('./routes/health.routes');

const app = express();

app.disable('x-powered-by');
app.use(helmet());

// Requests with no Origin header (server-to-server, curl) are always allowed.
// The extension's background service worker DOES send a chrome-extension://
// origin, so it's allowed unconditionally too — it's a first-party client the
// user installed, not a third-party site; CORS_ORIGINS only needs to list web
// origins (e.g. the admin dashboard). Rejections resolve with allowed=false
// instead of throwing, so a disallowed origin gets a clean 403 rather than
// falling through to the generic 500 handler.
app.use(
  cors({
    origin(origin, callback) {
      const isExtension = origin && origin.startsWith('chrome-extension://');
      const allowed = !origin || isExtension || env.corsOrigins.includes(origin);
      callback(null, allowed);
    },
    credentials: true,
  })
);

app.use((req, res, next) => {
  if (req.headers.origin && res.getHeader('Access-Control-Allow-Origin') === undefined) {
    return res.status(403).json({ error: 'Not allowed by CORS' });
  }
  next();
});

app.use(express.json({ limit: '1mb' }));

app.use(
  morgan(env.nodeEnv === 'production' ? 'combined' : 'dev', {
    stream: { write: (message) => logger.info(message.trim()) },
    skip: () => env.nodeEnv === 'test',
  })
);

app.use('/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/questions', apiLimiter, questionsRoutes);
app.use('/api/public-questions', apiLimiter, publicQuestionsRoutes);
app.use('/api/question-sets', apiLimiter, personalQuestionSetsRoutes);
app.use('/api/public-question-sets', apiLimiter, publicQuestionSetsRoutes);
app.use('/api/variables', apiLimiter, variablesRoutes);
app.use('/api/sync', apiLimiter, syncRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
