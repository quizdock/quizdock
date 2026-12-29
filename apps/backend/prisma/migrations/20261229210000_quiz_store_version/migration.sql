-- Which version of the store's quiz a copy was installed from: the store offers the next one.
-- Replayable: a rollback leaves the column in place (down.sql).
ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "store_version" TEXT;
