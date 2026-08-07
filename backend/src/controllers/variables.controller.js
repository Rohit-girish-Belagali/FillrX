const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

function serialize(row) {
  return {
    id: row.id,
    name: row.name,
    value: row.value,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const list = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM user_variables WHERE user_id = $1 ORDER BY name ASC',
    [req.user.id]
  );
  res.json({ variables: rows.map(serialize) });
});

const create = asyncHandler(async (req, res) => {
  const { name, value } = req.body;
  const existing = await db.query(
    'SELECT id FROM user_variables WHERE user_id = $1 AND name = $2',
    [req.user.id, name]
  );
  if (existing.rows.length > 0) {
    throw ApiError.conflict('A variable with this name already exists');
  }

  const { rows } = await db.query(
    `INSERT INTO user_variables (user_id, name, value) VALUES ($1, $2, $3) RETURNING *`,
    [req.user.id, name, value]
  );
  res.status(201).json({ variable: serialize(rows[0]) });
});

async function loadOwned(id, userId) {
  const { rows } = await db.query('SELECT * FROM user_variables WHERE id = $1 AND user_id = $2', [
    id,
    userId,
  ]);
  if (!rows[0]) throw ApiError.notFound('Variable not found');
  return rows[0];
}

const update = asyncHandler(async (req, res) => {
  await loadOwned(req.params.id, req.user.id);
  const { name, value } = req.body;
  const { rows } = await db.query(
    `UPDATE user_variables
     SET name = COALESCE($1, name), value = COALESCE($2, value), updated_at = NOW()
     WHERE id = $3 AND user_id = $4
     RETURNING *`,
    [name ?? null, value ?? null, req.params.id, req.user.id]
  );
  res.json({ variable: serialize(rows[0]) });
});

const remove = asyncHandler(async (req, res) => {
  await loadOwned(req.params.id, req.user.id);
  await db.query('DELETE FROM user_variables WHERE id = $1 AND user_id = $2', [
    req.params.id,
    req.user.id,
  ]);
  res.status(204).send();
});

module.exports = { list, create, update, remove };
