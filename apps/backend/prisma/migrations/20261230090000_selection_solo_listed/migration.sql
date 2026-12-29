-- A selection offered to play alone from the home page.
-- Replayable: a rollback leaves the column in place (down.sql).
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "solo_listed" BOOLEAN NOT NULL DEFAULT false;
