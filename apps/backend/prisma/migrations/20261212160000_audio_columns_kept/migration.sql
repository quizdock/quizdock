-- The quiz's loudness target and the audio targets stay as deprecated columns
-- (20261210140000_room_audio_settings). That migration dropped them before its release: a
-- database it ran on then gets them back here, at their defaults. Anywhere else, nothing changes.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AudioTarget') THEN
    CREATE TYPE "AudioTarget" AS ENUM ('projection', 'projection_remote', 'everyone');
  END IF;
END $$;

ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "loudness_target_lufs" INTEGER NOT NULL DEFAULT -16;
ALTER TABLE "quiz" ADD COLUMN IF NOT EXISTS "audio_target" "AudioTarget" NOT NULL DEFAULT 'projection_remote';
ALTER TABLE "question" ADD COLUMN IF NOT EXISTS "audio_target" "AudioTarget";
ALTER TABLE "slide" ADD COLUMN IF NOT EXISTS "audio_target" "AudioTarget";

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'quiz_loudness_target_lufs_check') THEN
    ALTER TABLE "quiz" ADD CONSTRAINT "quiz_loudness_target_lufs_check" CHECK ("loudness_target_lufs" IN (-14, -16, -23));
  END IF;
END $$;
