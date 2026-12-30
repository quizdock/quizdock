-- The language a selection's owner says it is in; without one, its quizzes'.
-- Replayable: a rollback leaves the column in place (down.sql).
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "language" VARCHAR(10);
