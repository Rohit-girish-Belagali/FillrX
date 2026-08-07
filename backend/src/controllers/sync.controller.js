const db = require('../db/pool');
const asyncHandler = require('../utils/asyncHandler');
const { serialize: serializePersonal } = require('./questions.controller');
const { serialize: serializePublic } = require('./publicQuestions.controller');
const { serialize: serializePersonalSet } = require('./personalQuestionSets.controller');
const { serialize: serializePublicSet } = require('./publicQuestionSets.controller');

// Single round-trip endpoint the extension calls on "Sync": returns the
// user's personal questions/sets, all public questions/sets, and variables.
const pull = asyncHandler(async (req, res) => {
  const [personal, publicQuestions, variables, personalSets, publicSets] = await Promise.all([
    db.query('SELECT * FROM personal_questions WHERE user_id = $1 ORDER BY updated_at DESC', [
      req.user.id,
    ]),
    db.query('SELECT * FROM public_questions ORDER BY updated_at DESC'),
    db.query('SELECT * FROM user_variables WHERE user_id = $1 ORDER BY name ASC', [req.user.id]),
    db.query(
      `SELECT s.*, COUNT(q.id) AS question_count
       FROM personal_question_sets s
       LEFT JOIN personal_questions q ON q.set_id = s.id
       WHERE s.user_id = $1
       GROUP BY s.id
       ORDER BY s.name ASC`,
      [req.user.id]
    ),
    db.query(
      `SELECT s.*, COUNT(q.id) AS question_count
       FROM public_question_sets s
       LEFT JOIN public_questions q ON q.set_id = s.id
       GROUP BY s.id
       ORDER BY s.name ASC`
    ),
  ]);

  res.json({
    personalQuestions: personal.rows.map(serializePersonal),
    publicQuestions: publicQuestions.rows.map(serializePublic),
    personalQuestionSets: personalSets.rows.map(serializePersonalSet),
    publicQuestionSets: publicSets.rows.map(serializePublicSet),
    variables: variables.rows.map((v) => ({
      id: v.id,
      name: v.name,
      value: v.value,
      updatedAt: v.updated_at,
    })),
    syncedAt: new Date().toISOString(),
  });
});

module.exports = { pull };
