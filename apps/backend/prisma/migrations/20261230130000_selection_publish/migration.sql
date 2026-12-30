-- What a selection is known by once published in a community store, as a quiz.
-- Replayable: a rollback leaves the columns in place (down.sql).
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "slug" TEXT;
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "community_at" TIMESTAMPTZ(6);
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "community_sha256" CHAR(64);
