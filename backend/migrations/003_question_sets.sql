-- Groups questions into named "sets" (e.g. "Set 1") so users and the admin
-- can organize related Q&A pairs together instead of one flat list.
-- Deleting a set deletes the questions it contains.

CREATE TABLE IF NOT EXISTS personal_question_sets (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, name)
);

CREATE TABLE IF NOT EXISTS public_question_sets (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE personal_questions
    ADD COLUMN IF NOT EXISTS set_id INTEGER REFERENCES personal_question_sets(id) ON DELETE CASCADE;

ALTER TABLE public_questions
    ADD COLUMN IF NOT EXISTS set_id INTEGER REFERENCES public_question_sets(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_personal_questions_set_id ON personal_questions(set_id);
CREATE INDEX IF NOT EXISTS idx_public_questions_set_id ON public_questions(set_id);
CREATE INDEX IF NOT EXISTS idx_personal_question_sets_user_id ON personal_question_sets(user_id);
