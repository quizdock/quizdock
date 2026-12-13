-- A host's music by period saved under a name (SPECIFICATIONS-MEDIA §9.3).
CREATE TABLE IF NOT EXISTS "music_setting" (
    "id" CHAR(26) NOT NULL,
    "owner_id" CHAR(26) NOT NULL,
    "name" TEXT NOT NULL,
    "periods" JSONB NOT NULL,
    "under_step" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "music_setting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "music_setting_owner_id_name_key" ON "music_setting"("owner_id", "name");

-- Run again over what the down leaves (SPECIFICATIONS-ROLLBACK §3): the table is still there.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'music_setting_owner_id_fkey') THEN
    ALTER TABLE "music_setting" ADD CONSTRAINT "music_setting_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
