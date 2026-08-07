const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

function serialize(row) {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    answerType: row.answer_type,
    setId: row.set_id,
    sourcePublicQuestionId: row.source_public_question_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function assertSetOwned(setId, userId) {
  if (setId === undefined || setId === null) return;
  const { rows } = await db.query(
    'SELECT id FROM personal_question_sets WHERE id = $1 AND user_id = $2',
    [setId, userId]
  );
  if (!rows[0]) throw ApiError.badRequest('Set not found');
}

const list = asyncHandler(async (req, res) => {
  const search = (req.query.search || '').trim();
  const setId = req.query.setId !== undefined ? Number(req.query.setId) : undefined;

  const conditions = ['user_id = $1'];
  const params = [req.user.id];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(question ILIKE $${params.length} OR answer ILIKE $${params.length})`);
  }
  if (setId !== undefined) {
    params.push(setId);
    conditions.push(`set_id = $${params.length}`);
  }

  const { rows } = await db.query(
    `SELECT * FROM personal_questions WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`,
    params
  );
  res.json({ questions: rows.map(serialize) });
});

const create = asyncHandler(async (req, res) => {
  const { question, answer, answerType, setId } = req.body;
  await assertSetOwned(setId, req.user.id);

  const { rows } = await db.query(
    `INSERT INTO personal_questions (user_id, question, answer, answer_type, set_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [req.user.id, question, answer, answerType || 'text', setId ?? null]
  );
  res.status(201).json({ question: serialize(rows[0]) });
});

async function loadOwned(id, userId) {
  const { rows } = await db.query(
    'SELECT * FROM personal_questions WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  if (!rows[0]) throw ApiError.notFound('Question not found');
  return rows[0];
}

const update = asyncHandler(async (req, res) => {
  await loadOwned(req.params.id, req.user.id);
  const { question, answer, answerType, setId } = req.body;
  const setProvided = Object.prototype.hasOwnProperty.call(req.body, 'setId');
  if (setProvided) await assertSetOwned(setId, req.user.id);

  const { rows } = await db.query(
    `UPDATE personal_questions
     SET question = COALESCE($1, question),
         answer = COALESCE($2, answer),
         answer_type = COALESCE($3, answer_type),
         set_id = CASE WHEN $4 THEN $5 ELSE set_id END,
         updated_at = NOW()
     WHERE id = $6 AND user_id = $7
     RETURNING *`,
    [
      question ?? null,
      answer ?? null,
      answerType ?? null,
      setProvided,
      setId ?? null,
      req.params.id,
      req.user.id,
    ]
  );
  res.json({ question: serialize(rows[0]) });
});

const remove = asyncHandler(async (req, res) => {
  await loadOwned(req.params.id, req.user.id);
  await db.query('DELETE FROM personal_questions WHERE id = $1 AND user_id = $2', [
    req.params.id,
    req.user.id,
  ]);
  res.status(204).send();
});

module.exports = { list, create, update, remove, serialize };
