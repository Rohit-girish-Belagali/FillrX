// Creates (or promotes) the admin user from ADMIN_EMAIL / ADMIN_PASSWORD in
// the environment. Safe to run repeatedly.
require('dotenv').config();
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const SALT_ROUNDS = 12;

async function run() {
  const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

  if (!DATABASE_URL) {
    console.error('DATABASE_URL is not set.');
    process.exit(1);
  }
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.error('ADMIN_EMAIL and ADMIN_PASSWORD must be set to seed the admin account.');
    process.exit(1);
  }
  if (ADMIN_PASSWORD.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: DATABASE_URL });
  const email = ADMIN_EMAIL.toLowerCase().trim();

  try {
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, SALT_ROUNDS);

    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, is_admin)
       VALUES ($1, $2, TRUE)
       ON CONFLICT (email)
       DO UPDATE SET password_hash = EXCLUDED.password_hash, is_admin = TRUE
       RETURNING id, email, is_admin`,
      [email, passwordHash]
    );

    console.log(`Admin user ready: ${rows[0].email} (id=${rows[0].id})`);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
