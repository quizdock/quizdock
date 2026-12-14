-- The file a quiz was imported from, and what the quiz was right after: importing
-- the same file again opens the copy its owner already has, as long as it is untouched.
ALTER TABLE "quiz" ADD COLUMN "import_sha256" CHAR(64),
                   ADD COLUMN "import_fingerprint" CHAR(64);
CREATE INDEX "quiz_owner_id_import_sha256_idx" ON "quiz"("owner_id", "import_sha256");
