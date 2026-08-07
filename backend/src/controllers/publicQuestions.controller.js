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
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function assertSetExists(setId) {
  if (setId === undefined || setId === null) return;
  const { rows } = await db.query('SELECT id FROM public_question_sets WHERE id = $1', [setId]);
  if (!rows[0]) throw ApiError.badRequest('Set not found');
}

const list = asyncHandler(async (req, res) => {
  const search = (req.query.search || '').trim();
  const setId = req.query.setId !== undefined ? Number(req.query.setId) : undefined;

  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(question ILIKE $${params.length} OR answer ILIKE $${params.length})`);
  }
  if (setId !== undefined) {
    params.push(setId);
    conditions.push(`set_id = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await db.query(
    `SELECT * FROM public_questions ${where} ORDER BY updated_at DESC`,
    params
  );
  res.json({ questions: rows.map(serialize) });
});

const create = asyncHandler(async (req, res) => {
  const { question, answer, answerType, setId } = req.body;
  await assertSetExists(setId);

  const { rows } = await db.query(
    `INSERT INTO public_questions (question, answer, answer_type, created_by, set_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [question, answer, answerType || 'text', req.user.id, setId ?? null]
  );
  res.status(201).json({ question: serialize(rows[0]) });
});

async function load(id) {
  const { rows } = await db.query('SELECT * FROM public_questions WHERE id = $1', [id]);
  if (!rows[0]) throw ApiError.notFound('Public question not found');
  return rows[0];
}

const update = asyncHandler(async (req, res) => {
  await load(req.params.id);
  const { question, answer, answerType, setId } = req.body;
  const setProvided = Object.prototype.hasOwnProperty.call(req.body, 'setId');
  if (setProvided) await assertSetExists(setId);

  const { rows } = await db.query(
    `UPDATE public_questions
     SET question = COALESCE($1, question),
         answer = COALESCE($2, answer),
         answer_type = COALESCE($3, answer_type),
         set_id = CASE WHEN $4 THEN $5 ELSE set_id END,
         updated_at = NOW()
     WHERE id = $6
     RETURNING *`,
    [question ?? null, answer ?? null, answerType ?? null, setProvided, setId ?? null, req.params.id]
  );
  res.json({ question: serialize(rows[0]) });
});

const remove = asyncHandler(async (req, res) => {
  await load(req.params.id);
  await db.query('DELETE FROM public_questions WHERE id = $1', [req.params.id]);
  res.status(204).send();
});

// Copies a single public question into the user's personal questions. If the
// source belongs to a public set, the copy is placed into a personal set of
// the same name (created on demand) so the grouping carries over.
const copy = asyncHandler(async (req, res) => {
  const source = await load(req.params.id);
  const { serialize: serializePersonal } = require('./questions.controller');

  let personalSetId = null;
  if (source.set_id) {
    const { rows: setRows } = await db.query('SELECT name FROM public_question_sets WHERE id = $1', [
      source.set_id,
    ]);
    if (setRows[0]) {
      const personalSets = require('./personalQuestionSets.controller');
      const personalSet = await personalSets.findOrCreateByName(req.user.id, setRows[0].name);
      personalSetId = personalSet.id;
    }
  }

  const { rows } = await db.query(
    `INSERT INTO personal_questions (user_id, question, answer, answer_type, source_public_question_id, set_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [req.user.id, source.question, source.answer, source.answer_type, source.id, personalSetId]
  );

  res.status(201).json({ question: serializePersonal(rows[0]) });
});

module.exports = { list, create, update, remove, copy, serialize };
