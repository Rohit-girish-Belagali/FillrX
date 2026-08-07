const env = require('../config/env');

function timestamp() {
  return new Date().toISOString();
}

function log(level, message, meta) {
  const entry = { level, message, timestamp: timestamp(), ...(meta ? { meta } : {}) };
  if (env.nodeEnv === 'test') return;
  const line = JSON.stringify(entry);
  if (level === 'error') {
    // eslint-disable-next-line no-console
    console.error(line);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}

module.exports = {
  info: (message, meta) => log('info', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  error: (message, meta) => log('error', message, meta),
};
