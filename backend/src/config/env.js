require('dotenv').config();

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  return value;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const nodeEnv = required('NODE_ENV', 'development');
const isTest = nodeEnv === 'test';

module.exports = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: parseInt(required('PORT', '4000'), 10),
  databaseUrl: isTest
    ? process.env.TEST_DATABASE_URL || process.env.DATABASE_URL
    : requireEnv('DATABASE_URL'),
  jwtSecret: isTest ? required('JWT_SECRET', 'test-secret') : requireEnv('JWT_SECRET'),
  jwtExpiresIn: required('JWT_EXPIRES_IN', '7d'),
  corsOrigins,
};
