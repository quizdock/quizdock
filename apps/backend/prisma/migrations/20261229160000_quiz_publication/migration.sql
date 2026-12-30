-- Whom a quiz is for, how hard it is, and its last file for the community store.
-- Replayable: a rollback leaves the columns in place (down.sql).
ALTER TABLE "quiz"
  ADD COLUMN IF NOT EXISTS "audience" TEXT,
  ADD COLUMN IF NOT EXISTS "difficulty" TEXT,
  ADD COLUMN IF NOT EXISTS "community_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "community_sha256" CHAR(64);
