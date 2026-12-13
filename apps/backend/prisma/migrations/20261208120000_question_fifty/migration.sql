-- A question's 50:50: the wrong answers it strikes, when, and what it costs; and what a
-- question's hint and 50:50 cost in a session's report.
ALTER TABLE "question" ADD COLUMN IF NOT EXISTS "fifty" JSONB;
ALTER TABLE "answer_option" ADD COLUMN IF NOT EXISTS "struck" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "question_result_stat" ADD COLUMN IF NOT EXISTS "hints" JSONB;
