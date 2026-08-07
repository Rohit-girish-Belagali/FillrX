const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const personalSets = require('./personalQuestionSets.controller');
const { serialize: serializePersonalQuestion } = require('./questions.controller');

function serialize(row) {
  return {
    id: row.id,
    name: row.name,
    questionCount: row.question_count !== undefined ? Number(row.question_count) : undefined,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const list = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT s.*, COUNT(q.id) AS question_count
     FROM public_question_sets s
     LEFT JOIN public_questions q ON q.set_id = s.id
     GROUP BY s.id
     ORDER BY s.name ASC`
  );
  res.json({ sets: rows.map(serialize) });
});

const create = asyncHandler(async (req, res) => {
  const { name } = req.body;
  const existing = await db.query('SELECT id FROM public_question_sets WHERE name = $1', [name]);
  if (existing.rows.length > 0) {
    throw ApiError.conflict('A set with this name already exists');
  }

  const { rows } = await db.query(
    `INSERT INTO public_question_sets (name, created_by) VALUES ($1, $2) RETURNING *`,
    [name, req.user.id]
  );
  res.status(201).json({ set: serialize({ ...rows[0], question_count: 0 }) });
});

async function load(id) {
  const { rows } = await db.query('SELECT * FROM public_question_sets WHERE id = $1', [id]);
  if (!rows[0]) throw ApiError.notFound('Set not found');
  return rows[0];
}

const update = asyncHandler(async (req, res) => {
  await load(req.params.id);
  const { name } = req.body;
  const { rows } = await db.query(
    `UPDATE public_question_sets
     SET name = COALESCE($1, name), updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [name ?? null, req.params.id]
  );
  res.json({ set: serialize(rows[0]) });
});

const remove = asyncHandler(async (req, res) => {
  await load(req.params.id);
  await db.query('DELETE FROM public_question_sets WHERE id = $1', [req.params.id]);
  res.status(204).send();
});

// Copies every question in a public set into a personal set of the same
// name (creating it if needed), preserving the grouping the admin defined.
const copy = asyncHandler(async (req, res) => {
  const sourceSet = await load(req.params.id);
  const { rows: sourceQuestions } = await db.query(
    'SELECT * FROM public_questions WHERE set_id = $1',
    [sourceSet.id]
  );

  const result = await db.withTransaction(async (client) => {
    const personalSet = await personalSets.findOrCreateByName(req.user.id, sourceSet.name, client);

    const copied = [];
    for (const q of sourceQuestions) {
      const { rows } = await client.query(
        `INSERT INTO personal_questions (user_id, question, answer, answer_type, source_public_question_id, set_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [req.user.id, q.question, q.answer, q.answer_type, q.id, personalSet.id]
      );
      copied.push(rows[0]);
    }

    return { personalSet, copied };
  });

  res.status(201).json({
    set: personalSets.serialize({ ...result.personalSet, question_count: result.copied.length }),
    questions: result.copied.map(serializePersonalQuestion),
  });
});

module.exports = { list, create, update, remove, copy, serialize };
