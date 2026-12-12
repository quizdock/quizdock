-- The step model's storage (SPECIFICATIONS-STEP-MODEL §7): one table of steps, one of their
-- elements. Questions and slides become steps that keep their ids, so every reference made
-- stays true; their media, style, reveal, hint, 50:50 and explanation become elements. The
-- answers' and the archive's tables gain a step_id, the same value as their question_id.
-- Expand, then contract (SPECIFICATIONS-ROLLBACK §3): `question` and `slide` stay, frozen,
-- until their window has passed. Run again over its ghosts (after a rollback), it takes the
-- questions and slides as they are then: the release rolled back to edited them.

CREATE TABLE IF NOT EXISTS "step" (
    "id" CHAR(26) NOT NULL,
    "quiz_id" CHAR(26) NOT NULL,
    "order_index" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "prompt" TEXT NOT NULL DEFAULT '',
    "layout" TEXT,
    "media_position" "MediaPosition" NOT NULL DEFAULT 'bottom',
    "config" JSONB NOT NULL DEFAULT '{}',
    "blocks" JSONB,
    "background_media_id" CHAR(26),
    "background_gradient" JSONB,
    "background_style" JSONB,
    "text_tone" "slide_text_tone" NOT NULL DEFAULT 'light',
    "text_outline" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "step_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "step_element" (
    "id" CHAR(26) NOT NULL,
    "step_id" CHAR(26) NOT NULL,
    "kind" TEXT NOT NULL,
    "order_index" INTEGER NOT NULL,
    "anchor" JSONB,
    "offset_s" INTEGER,
    "data" JSONB NOT NULL DEFAULT '{}',
    "visual_media_id" CHAR(26),
    "audio_media_id" CHAR(26),
    CONSTRAINT "step_element_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "step_quiz_id_idx" ON "step"("quiz_id");
CREATE UNIQUE INDEX IF NOT EXISTS "step_quiz_id_order_index_key" ON "step"("quiz_id", "order_index");
CREATE INDEX IF NOT EXISTS "step_element_step_id_idx" ON "step_element"("step_id");

ALTER TABLE "answer_option" ADD COLUMN IF NOT EXISTS "step_id" CHAR(26);
ALTER TABLE "accepted_answer" ADD COLUMN IF NOT EXISTS "step_id" CHAR(26);
ALTER TABLE "answer_log" ADD COLUMN IF NOT EXISTS "step_id" CHAR(26);
ALTER TABLE "question_result_stat" ADD COLUMN IF NOT EXISTS "step_id" CHAR(26);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_quiz_id_fkey') THEN
    ALTER TABLE "step" ADD CONSTRAINT "step_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_background_media_id_fkey') THEN
    ALTER TABLE "step" ADD CONSTRAINT "step_background_media_id_fkey" FOREIGN KEY ("background_media_id") REFERENCES "media_asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_element_step_id_fkey') THEN
    ALTER TABLE "step_element" ADD CONSTRAINT "step_element_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "step"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_element_visual_media_id_fkey') THEN
    ALTER TABLE "step_element" ADD CONSTRAINT "step_element_visual_media_id_fkey" FOREIGN KEY ("visual_media_id") REFERENCES "media_asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_element_audio_media_id_fkey') THEN
    ALTER TABLE "step_element" ADD CONSTRAINT "step_element_audio_media_id_fkey" FOREIGN KEY ("audio_media_id") REFERENCES "media_asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- The steps, from the questions and slides. The sequence: each slide before the question it
-- is anchored to, in its order; the slides anchored to none at the end.
DELETE FROM "step" WHERE "id" NOT IN (SELECT "id" FROM "question" UNION ALL SELECT "id" FROM "slide");
-- Out of the way of the new places (`step_quiz_id_order_index_key`).
UPDATE "step" SET "order_index" = -1 - "order_index" WHERE "order_index" >= 0;

WITH "step_place" AS (
SELECT "id", (row_number() OVER (PARTITION BY "quiz_id" ORDER BY k1, k2, k3, "id") - 1)::int AS "pos"
FROM (
  SELECT x."id", x."quiz_id", x."order_index" AS k1, 1 AS k2, 0 AS k3 FROM "question" x
  UNION ALL
  SELECT s."id", s."quiz_id", COALESCE(b."order_index", 2147483647), 0, s."order_index"
  FROM "slide" s LEFT JOIN "question" b ON b."id" = s."before_question_id"
) seq
)
INSERT INTO "step" ("id", "quiz_id", "order_index", "type", "prompt", "layout", "media_position",
  "config", "blocks", "background_media_id", "background_gradient", "background_style",
  "text_tone", "text_outline", "created_at", "updated_at")
SELECT x."id", x."quiz_id", p."pos", x."type"::text, x."prompt", NULL, x."media_position",
  jsonb_build_object(
    'timeLimitS', x."time_limit_s", 'revealDelayS', x."reveal_delay_s",
    'timerAfterMedia', x."timer_after_media", 'pointsMode', x."points_mode"::text,
    'scoring', x."scoring"::text, 'numericValue', x."numeric_value",
    'numericTolerance', x."numeric_tolerance", 'multiSelect', x."multi_select"),
  NULL, x."background_media_id", x."background_gradient", x."background_style",
  x."text_tone", x."text_outline", x."created_at", x."updated_at"
FROM "question" x JOIN "step_place" p ON p."id" = x."id"
UNION ALL
SELECT s."id", s."quiz_id", p."pos", 'slide', '', NULL, s."media_position",
  jsonb_build_object('displayDelayS', s."display_delay_s"),
  s."blocks", s."media_id", s."gradient", s."background_style",
  s."text_tone", s."text_outline", s."created_at", s."updated_at"
FROM "slide" s JOIN "step_place" p ON p."id" = s."id"
-- A step already there (a ghost) keeps its layout: the release rolled back to never held one.
ON CONFLICT ("id") DO UPDATE SET
  "quiz_id" = EXCLUDED."quiz_id", "order_index" = EXCLUDED."order_index",
  "type" = EXCLUDED."type", "prompt" = EXCLUDED."prompt",
  "media_position" = EXCLUDED."media_position", "config" = EXCLUDED."config",
  "blocks" = EXCLUDED."blocks", "background_media_id" = EXCLUDED."background_media_id",
  "background_gradient" = EXCLUDED."background_gradient",
  "background_style" = EXCLUDED."background_style", "text_tone" = EXCLUDED."text_tone",
  "text_outline" = EXCLUDED."text_outline", "updated_at" = EXCLUDED."updated_at";

-- Their elements, in the order of the registry. An element converted keeps an id made from its
-- step and its kind, the same each time; a hint's media its JSON names but the library lost
-- are left out, as its media now have keys.
DELETE FROM "step_element";

INSERT INTO "step_element" ("id", "step_id", "kind", "order_index", "anchor", "offset_s", "data",
  "visual_media_id", "audio_media_id")
SELECT upper(substr(md5(e."step_id" || ':' || e."kind"), 1, 26)), e.*
FROM (
  -- A question's picture or video, framed by its style (its reveal apart).
  SELECT x."id" AS "step_id", m."kind"::text AS "kind", 0 AS "order_index", NULL::jsonb AS "anchor",
    NULL::int AS "offset_s", CASE WHEN jsonb_typeof(x."media_style") = 'object' THEN x."media_style" ELSE '{}'::jsonb END - 'revealS' AS "data",
    x."visual_media_id" AS "visual_media_id", NULL::char(26) AS "audio_media_id"
  FROM "question" x JOIN "media_asset" m ON m."id" = x."visual_media_id"
  WHERE m."kind" IN ('image', 'video')
  UNION ALL
  SELECT x."id", 'audio', 1, NULL, NULL, jsonb_build_object('waveformSize', x."waveform_size"::text),
    NULL, x."audio_media_id"
  FROM "question" x WHERE x."audio_media_id" IS NOT NULL
  UNION ALL
  -- The reveal of its picture, a part of it.
  SELECT x."id", 'reveal', 2, NULL, NULL, jsonb_build_object('revealS', x."media_style"->'revealS'),
    NULL, NULL
  FROM "question" x JOIN "media_asset" m ON m."id" = x."visual_media_id"
  WHERE m."kind" = 'image' AND jsonb_typeof(x."media_style"->'revealS') = 'number'
  UNION ALL
  SELECT x."id", 'hint', 3, NULL, (x."hint"->>'afterS')::int,
    jsonb_build_object('text', COALESCE(x."hint"->>'text', ''), 'penaltyPct', x."hint"->'penaltyPct'),
    (SELECT m."id" FROM "media_asset" m
      WHERE m."id" = COALESCE(x."hint"->>'imageMediaId', x."hint"->>'videoMediaId')),
    (SELECT m."id" FROM "media_asset" m WHERE m."id" = x."hint"->>'audioMediaId')
  FROM "question" x WHERE jsonb_typeof(x."hint") = 'object'
  UNION ALL
  SELECT x."id", 'fifty', 4, NULL, (x."fifty"->>'afterS')::int,
    jsonb_build_object('penaltyPct', x."fifty"->'penaltyPct'), NULL, NULL
  FROM "question" x WHERE jsonb_typeof(x."fifty") = 'object'
  UNION ALL
  SELECT x."id", 'explanation', 5, NULL, NULL, jsonb_build_object('text', x."answer_explanation"),
    NULL, NULL
  FROM "question" x WHERE COALESCE(x."answer_explanation", '') <> ''
  UNION ALL
  -- A slide's picture, or its video with how it plays.
  SELECT s."id", 'image', 0, NULL, NULL, CASE WHEN jsonb_typeof(s."media_style") = 'object' THEN s."media_style" ELSE '{}'::jsonb END, s."image_media_id", NULL
  FROM "slide" s WHERE s."image_media_id" IS NOT NULL
  UNION ALL
  SELECT s."id", 'video', 0, NULL, NULL,
    CASE WHEN jsonb_typeof(s."media_style") = 'object' THEN s."media_style" ELSE '{}'::jsonb END
      || jsonb_build_object('loop', s."video_loop", 'sound', s."video_sound"),
    s."video_media_id", NULL
  FROM "slide" s WHERE s."video_media_id" IS NOT NULL AND s."image_media_id" IS NULL
  UNION ALL
  SELECT s."id", 'audio', 1, NULL, NULL, jsonb_build_object('waveformSize', s."waveform_size"::text),
    NULL, s."audio_media_id"
  FROM "slide" s WHERE s."audio_media_id" IS NOT NULL
) e;

-- The answers and the archive point to the step, the same value; the old column is no longer
-- written. What the release rolled back to wrote has no step_id yet.
UPDATE "answer_option" SET "step_id" = "question_id"
  WHERE "question_id" IS NOT NULL AND "step_id" IS DISTINCT FROM "question_id";
UPDATE "accepted_answer" SET "step_id" = "question_id"
  WHERE "question_id" IS NOT NULL AND "step_id" IS DISTINCT FROM "question_id";
UPDATE "answer_log" SET "step_id" = "question_id"
  WHERE "question_id" IS NOT NULL AND "step_id" IS DISTINCT FROM "question_id";
UPDATE "question_result_stat" SET "step_id" = "question_id"
  WHERE "question_id" IS NOT NULL AND "step_id" IS DISTINCT FROM "question_id";

ALTER TABLE "answer_option" ALTER COLUMN "step_id" SET NOT NULL;
ALTER TABLE "answer_option" ALTER COLUMN "question_id" DROP NOT NULL;
ALTER TABLE "accepted_answer" ALTER COLUMN "step_id" SET NOT NULL;
ALTER TABLE "accepted_answer" ALTER COLUMN "question_id" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "answer_option_step_id_idx" ON "answer_option"("step_id");
CREATE UNIQUE INDEX IF NOT EXISTS "answer_option_step_id_order_index_key" ON "answer_option"("step_id", "order_index");
CREATE INDEX IF NOT EXISTS "accepted_answer_step_id_normalized_idx" ON "accepted_answer"("step_id", "normalized");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'answer_option_step_id_fkey') THEN
    ALTER TABLE "answer_option" ADD CONSTRAINT "answer_option_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "step"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'accepted_answer_step_id_fkey') THEN
    ALTER TABLE "accepted_answer" ADD CONSTRAINT "accepted_answer_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "step"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'question_result_stat_step_id_fkey') THEN
    ALTER TABLE "question_result_stat" ADD CONSTRAINT "question_result_stat_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "step"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'answer_log_step_id_fkey') THEN
    ALTER TABLE "answer_log" ADD CONSTRAINT "answer_log_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "step"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
