-- Who hears and the loudness target are the room's settings (SPECIFICATIONS-MEDIA §11):
-- the quiz's defaults and the per-question and per-slide overrides go.
ALTER TABLE "quiz" DROP COLUMN "loudness_target_lufs";
ALTER TABLE "quiz" DROP COLUMN "audio_target";
ALTER TABLE "question" DROP COLUMN "audio_target";
ALTER TABLE "slide" DROP COLUMN "audio_target";
DROP TYPE "AudioTarget";
