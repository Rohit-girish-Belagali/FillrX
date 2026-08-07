const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { resetDatabase, applyMigrations, databaseUrl } = require('./helpers');

test('backend API', async (t) => {
  if (!databaseUrl) {
    t.skip('No TEST_DATABASE_URL / DATABASE_URL configured; skipping integration tests.');
    return;
  }

  await applyMigrations();
  await resetDatabase();

  const app = require('../src/app');
  const db = require('../src/db/pool');

  let userToken;
  let adminToken;
  let publicQuestionId;
  let personalQuestionId;

  await t.test('registers a user', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'user@example.com', password: 'password123' });
    assert.equal(res.status, 201);
    assert.ok(res.body.token);
    userToken = res.body.token;
  });

  await t.test('rejects duplicate registration', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'user@example.com', password: 'password123' });
    assert.equal(res.status, 409);
  });

  await t.test('logs in', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'password123' });
    assert.equal(res.status, 200);
    assert.ok(res.body.token);
  });

  await t.test('rejects bad login', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'wrong-password' });
    assert.equal(res.status, 401);
  });

  await t.test('creates a personal question', async () => {
    const res = await request(app)
      .post('/api/questions')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ question: 'Email Address', answer: 'john@example.com', answerType: 'text' });
    assert.equal(res.status, 201);
    assert.equal(res.body.question.question, 'Email Address');
    personalQuestionId = res.body.question.id;
  });

  await t.test('lists and searches personal questions', async () => {
    const res = await request(app)
      .get('/api/questions?search=email')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.questions.length, 1);
  });

  await t.test('updates a personal question', async () => {
    const res = await request(app)
      .put(`/api/questions/${personalQuestionId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ answer: 'jane@example.com' });
    assert.equal(res.status, 200);
    assert.equal(res.body.question.answer, 'jane@example.com');
  });

  await t.test('blocks non-admin from creating a public question', async () => {
    const res = await request(app)
      .post('/api/public-questions')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ question: 'Full Name', answer: 'Jane Doe' });
    assert.equal(res.status, 403);
  });

  await t.test('promotes a user to admin directly for setup, then creates a public question', async () => {
    await db.query('UPDATE users SET is_admin = TRUE WHERE email = $1', ['user@example.com']);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'password123' });
    adminToken = login.body.token;

    const res = await request(app)
      .post('/api/public-questions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ question: 'Full Name', answer: 'My name is {{name}}', answerType: 'fill_blank' });
    assert.equal(res.status, 201);
    publicQuestionId = res.body.question.id;
  });

  await t.test('lists public questions', async () => {
    const res = await request(app)
      .get('/api/public-questions')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.questions.length, 1);
  });

  await t.test('copies a public question into personal questions without linking edits', async () => {
    const copyRes = await request(app)
      .post(`/api/public-questions/${publicQuestionId}/copy`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(copyRes.status, 201);
    const copiedId = copyRes.body.question.id;

    await request(app)
      .put(`/api/questions/${copiedId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ answer: 'My name is {{name}}, edited' });

    const originalRes = await request(app)
      .get('/api/public-questions')
      .set('Authorization', `Bearer ${adminToken}`);
    const original = originalRes.body.questions.find((q) => q.id === publicQuestionId);
    assert.equal(original.answer, 'My name is {{name}}');
  });

  await t.test('manages variables', async () => {
    const create = await request(app)
      .post('/api/variables')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'name', value: 'Jane Doe' });
    assert.equal(create.status, 201);

    const list = await request(app)
      .get('/api/variables')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.variables.length, 1);
  });

  await t.test('rejects requests without a token', async () => {
    const res = await request(app).get('/api/questions');
    assert.equal(res.status, 401);
  });

  await t.test('health check reports ok', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
  });

  let publicSetId;
  let firstPublicQuestionInSetId;

  await t.test('admin creates a public set with two questions', async () => {
    const setRes = await request(app)
      .post('/api/public-question-sets')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Set 1' });
    assert.equal(setRes.status, 201);
    assert.equal(setRes.body.set.questionCount, 0);
    publicSetId = setRes.body.set.id;

    const q1 = await request(app)
      .post('/api/public-questions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ question: 'Capital of India', answer: 'Delhi', setId: publicSetId });
    assert.equal(q1.status, 201);
    assert.equal(q1.body.question.setId, publicSetId);
    firstPublicQuestionInSetId = q1.body.question.id;

    const q2 = await request(app)
      .post('/api/public-questions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ question: 'Capital of France', answer: 'Paris', setId: publicSetId });
    assert.equal(q2.status, 201);
  });

  await t.test('lists public sets with question counts', async () => {
    const res = await request(app)
      .get('/api/public-question-sets')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    const set1 = res.body.sets.find((s) => s.id === publicSetId);
    assert.equal(set1.questionCount, 2);
  });

  await t.test('filters public questions by setId', async () => {
    const res = await request(app)
      .get(`/api/public-questions?setId=${publicSetId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.questions.length, 2);
  });

  await t.test(
    'copying a single question from a set auto-creates a matching personal set',
    async () => {
      const res = await request(app)
        .post(`/api/public-questions/${firstPublicQuestionInSetId}/copy`)
        .set('Authorization', `Bearer ${userToken}`);
      assert.equal(res.status, 201);
      assert.ok(res.body.question.setId, 'copied question should belong to a personal set');

      const sets = await request(app)
        .get('/api/question-sets')
        .set('Authorization', `Bearer ${userToken}`);
      const mirrored = sets.body.sets.find((s) => s.id === res.body.question.setId);
      assert.equal(mirrored.name, 'Set 1');
    }
  );

  await t.test('copying an entire public set copies all its questions at once', async () => {
    const res = await request(app)
      .post(`/api/public-question-sets/${publicSetId}/copy`)
      .set('Authorization', `Bearer ${adminToken}`); // adminToken's user also acts as a regular user here
    assert.equal(res.status, 201);
    assert.equal(res.body.set.name, 'Set 1');
    assert.equal(res.body.questions.length, 2);

    // Note: adminToken and userToken are the same underlying user (promoted
    // mid-suite above), and a prior test already copied one question into
    // this same-named personal set — so the total is >= the 2 just copied,
    // not strictly 2.
    const filtered = await request(app)
      .get(`/api/questions?setId=${res.body.set.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.ok(filtered.body.questions.length >= 2);
  });

  await t.test('deleting a set cascades to delete its questions', async () => {
    const del = await request(app)
      .delete(`/api/public-question-sets/${publicSetId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(del.status, 204);

    const remaining = await request(app)
      .get('/api/public-questions')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.ok(!remaining.body.questions.some((q) => q.setId === publicSetId));
  });

  await db.pool.end();
});
