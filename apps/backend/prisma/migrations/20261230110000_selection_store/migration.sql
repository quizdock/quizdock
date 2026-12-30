-- A selection's own picture, and what it was installed from in the store.
-- Replayable: a rollback leaves the columns in place (down.sql).
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "cover_media_id" CHAR(26);
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "store_source" TEXT;
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "store_version" TEXT;
ALTER TABLE "selection" ADD COLUMN IF NOT EXISTS "import_fingerprint" CHAR(64);
ALTER TABLE "selection" DROP CONSTRAINT IF EXISTS "selection_cover_media_id_fkey";
ALTER TABLE "selection" ADD CONSTRAINT "selection_cover_media_id_fkey"
  FOREIGN KEY ("cover_media_id") REFERENCES "media_asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
