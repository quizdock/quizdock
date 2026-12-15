-- The file a quiz was imported from, and what the quiz was right after: importing
-- the same file again opens the copy its owner already has, as long as it is untouched.
-- Replayable: a rollback leaves the columns and the index in place (down.sql).
ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "import_sha256" CHAR(64),
                   ADD COLUMN IF NOT EXISTS "import_fingerprint" CHAR(64);
CREATE INDEX IF NOT EXISTS "quiz_owner_id_import_sha256_idx" ON "quiz"("owner_id", "import_sha256");
