-- The store's quiz a copy was installed from: its owner's store says "Open", not "Install".
-- Replayable: a rollback leaves the column in place (down.sql).
ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "store_source" TEXT;
