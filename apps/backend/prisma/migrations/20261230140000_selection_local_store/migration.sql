-- The entry a selection has in the store of this server, kept once withdrawn, as a quiz.
-- Replayable: a rollback leaves the column in place (down.sql).
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "publication_id" CHAR(26);
