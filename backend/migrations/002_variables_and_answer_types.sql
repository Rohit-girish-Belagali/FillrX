-- Adds support for answer types (plain text / fill-in-the-blank templates)
-- and a per-user variables system used to resolve {{placeholders}} inside
-- fill-in-the-blank answer templates at autofill time.

CREATE TABLE IF NOT EXISTS user_variables (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_user_variables_user_id ON user_variables(user_id);

ALTER TABLE public_questions
    ADD COLUMN IF NOT EXISTS answer_type TEXT NOT NULL DEFAULT 'text'
        CHECK (answer_type IN ('text', 'fill_blank'));

ALTER TABLE personal_questions
    ADD COLUMN IF NOT EXISTS answer_type TEXT NOT NULL DEFAULT 'text'
        CHECK (answer_type IN ('text', 'fill_blank'));
