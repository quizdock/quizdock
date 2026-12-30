-- The number of the version a quiz or a selection of the store was installed at.
-- Replayable: a rollback leaves the columns in place (down.sql).
ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "store_revision" INTEGER;
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "store_revision" INTEGER;
