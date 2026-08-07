process.env.NODE_ENV = 'test';

const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
require('dotenv').config();

const databaseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;

async function resetDatabase() {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  try {
    await client.query(
      'TRUNCATE users, public_questions, personal_questions, user_variables RESTART IDENTITY CASCADE'
    );
  } finally {
    client.release();
    await pool.end();
  }
}

async function applyMigrations() {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const migrationsDir = path.join(__dirname, '..', 'migrations');
  try {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query(sql);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

module.exports = { resetDatabase, applyMigrations, databaseUrl };
