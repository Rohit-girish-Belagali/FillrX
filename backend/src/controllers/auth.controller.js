const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db/pool');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const SALT_ROUNDS = 12;

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, isAdmin: user.is_admin },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function toPublicUser(user) {
  return { id: user.id, email: user.email, isAdmin: user.is_admin };
}

const register = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = email.toLowerCase().trim();

  const existing = await db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
  if (existing.rows.length > 0) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, is_admin)
     VALUES ($1, $2, FALSE)
     RETURNING id, email, is_admin`,
    [normalizedEmail, passwordHash]
  );

  const user = rows[0];
  const token = signToken(user);
  res.status(201).json({ token, user: toPublicUser(user) });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = email.toLowerCase().trim();

  const { rows } = await db.query(
    'SELECT id, email, password_hash, is_admin FROM users WHERE email = $1',
    [normalizedEmail]
  );
  const user = rows[0];

  if (!user) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const token = signToken(user);
  res.json({ token, user: toPublicUser(user) });
});

const me = asyncHandler(async (req, res) => {
  const { rows } = await db.query('SELECT id, email, is_admin FROM users WHERE id = $1', [
    req.user.id,
  ]);
  if (!rows[0]) throw ApiError.notFound('User not found');
  res.json({ user: toPublicUser(rows[0]) });
});

module.exports = { register, login, me };
