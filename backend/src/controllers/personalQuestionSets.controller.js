const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

function serialize(row) {
  return {
    id: row.id,
    name: row.name,
    questionCount: row.question_count !== undefined ? Number(row.question_count) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const list = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT s.*, COUNT(q.id) AS question_count
     FROM personal_question_sets s
     LEFT JOIN personal_questions q ON q.set_id = s.id
     WHERE s.user_id = $1
     GROUP BY s.id
     ORDER BY s.name ASC`,
    [req.user.id]
  );
  res.json({ sets: rows.map(serialize) });
});

const create = asyncHandler(async (req, res) => {
  const { name } = req.body;
  const existing = await db.query(
    'SELECT id FROM personal_question_sets WHERE user_id = $1 AND name = $2',
    [req.user.id, name]
  );
  if (existing.rows.length > 0) {
    throw ApiError.conflict('A set with this name already exists');
  }

  const { rows } = await db.query(
    `INSERT INTO personal_question_sets (user_id, name) VALUES ($1, $2) RETURNING *`,
    [req.user.id, name]
  );
  res.status(201).json({ set: serialize({ ...rows[0], question_count: 0 }) });
});

async function loadOwned(id, userId) {
  const { rows } = await db.query(
    'SELECT * FROM personal_question_sets WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  if (!rows[0]) throw ApiError.notFound('Set not found');
  return rows[0];
}

const update = asyncHandler(async (req, res) => {
  await loadOwned(req.params.id, req.user.id);
  const { name } = req.body;
  const { rows } = await db.query(
    `UPDATE personal_question_sets
     SET name = COALESCE($1, name), updated_at = NOW()
     WHERE id = $2 AND user_id = $3
     RETURNING *`,
    [name ?? null, req.params.id, req.user.id]
  );
  res.json({ set: serialize(rows[0]) });
});

const remove = asyncHandler(async (req, res) => {
  await loadOwned(req.params.id, req.user.id);
  await db.query('DELETE FROM personal_question_sets WHERE id = $1 AND user_id = $2', [
    req.params.id,
    req.user.id,
  ]);
  res.status(204).send();
});

// Finds a personal set by name for this user, creating it if it doesn't
// exist yet. Used to mirror a public set's name when copying into My Questions.
async function findOrCreateByName(userId, name, client = db) {
  const existing = await client.query(
    'SELECT * FROM personal_question_sets WHERE user_id = $1 AND name = $2',
    [userId, name]
  );
  if (existing.rows[0]) return existing.rows[0];

  const { rows } = await client.query(
    `INSERT INTO personal_question_sets (user_id, name) VALUES ($1, $2) RETURNING *`,
    [userId, name]
  );
  return rows[0];
}

module.exports = { list, create, update, remove, serialize, findOrCreateByName };
