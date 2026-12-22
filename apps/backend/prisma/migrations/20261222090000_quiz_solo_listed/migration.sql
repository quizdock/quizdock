-- A quiz its host offers to play alone from the home page (SPECIFICATIONS-SOLO).
-- Replayable: a rollback leaves the column in place (down.sql).
ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "solo_listed" BOOLEAN NOT NULL DEFAULT false;
