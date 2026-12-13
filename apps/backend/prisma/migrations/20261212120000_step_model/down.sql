-- Back to a release before the step model (SPECIFICATIONS-ROLLBACK §3). `question` and `slide`
-- are rebuilt from the steps, so the release rolled back to finds what was edited since; the
-- answers and the archive point to their question again. The step tables and the step_id
-- columns stay as ghosts, their NOT NULL relaxed; an upgrade again takes the questions and
-- slides as that release left them.
-- Kept on the ghosts for an upgrade again: a step's layout.
-- Lost meanwhile: a slide's video settings without its video, a question's or a slide's
-- waveform size without its sound, and a style without its visual, which take their defaults.

-- The questions: the steps that take answers, numbered among themselves.
DELETE FROM "question" WHERE "id" NOT IN (SELECT "id" FROM "step" WHERE "type" <> 'slide');
UPDATE "question" SET "order_index" = -1 - "order_index" WHERE "order_index" >= 0;

INSERT INTO "question" ("id", "quiz_id", "order_index", "type", "prompt", "visual_media_id",
  "audio_media_id", "answer_explanation", "background_media_id", "background_gradient",
  "background_style", "text_tone", "text_outline", "time_limit_s", "reveal_delay_s",
  "waveform_size", "media_position", "media_style", "hint", "fifty", "timer_after_media",
  "points_mode", "scoring", "numeric_value", "numeric_tolerance", "multi_select", "created_at",
  "updated_at")
SELECT st."id", st."quiz_id",
  (row_number() OVER (PARTITION BY st."quiz_id" ORDER BY st."order_index") - 1)::int,
  st."type"::"question_type", st."prompt", v."visual_media_id", a."audio_media_id",
  ex."data"->>'text', st."background_media_id", st."background_gradient", st."background_style",
  st."text_tone", st."text_outline",
  COALESCE((st."config"->>'timeLimitS')::int, 20), (st."config"->>'revealDelayS')::int,
  COALESCE(a."data"->>'waveformSize', 'M')::"WaveformSize", st."media_position",
  CASE WHEN v."id" IS NULL THEN NULL
    ELSE NULLIF(v."data" || CASE WHEN r."id" IS NULL THEN '{}'::jsonb
      ELSE jsonb_build_object('revealS', r."data"->'revealS') END, '{}'::jsonb) END,
  CASE WHEN h."id" IS NULL THEN NULL
    ELSE jsonb_strip_nulls(jsonb_build_object(
      'text', COALESCE(h."data"->>'text', ''), 'afterS', h."offset_s",
      'penaltyPct', h."data"->'penaltyPct',
      'imageMediaId', CASE WHEN hv."kind" = 'image' THEN h."visual_media_id" END,
      'videoMediaId', CASE WHEN hv."kind" = 'video' THEN h."visual_media_id" END,
      'audioMediaId', h."audio_media_id")) END,
  CASE WHEN f."id" IS NULL THEN NULL
    ELSE jsonb_build_object('afterS', f."offset_s", 'penaltyPct', f."data"->'penaltyPct') END,
  COALESCE((st."config"->>'timerAfterMedia')::boolean, false),
  COALESCE(st."config"->>'pointsMode', 'standard')::"points_mode",
  COALESCE(st."config"->>'scoring', 'standard')::"question_scoring",
  (st."config"->>'numericValue')::numeric, (st."config"->>'numericTolerance')::numeric,
  COALESCE((st."config"->>'multiSelect')::boolean, false), st."created_at", st."updated_at"
FROM "step" st
LEFT JOIN "step_element" v ON v."step_id" = st."id" AND v."kind" IN ('image', 'video')
LEFT JOIN "step_element" a ON a."step_id" = st."id" AND a."kind" = 'audio'
LEFT JOIN "step_element" r ON r."step_id" = st."id" AND r."kind" = 'reveal'
LEFT JOIN "step_element" h ON h."step_id" = st."id" AND h."kind" = 'hint'
LEFT JOIN "media_asset" hv ON hv."id" = h."visual_media_id"
LEFT JOIN "step_element" f ON f."step_id" = st."id" AND f."kind" = 'fifty'
LEFT JOIN "step_element" ex ON ex."step_id" = st."id" AND ex."kind" = 'explanation'
WHERE st."type" <> 'slide'
ON CONFLICT ("id") DO UPDATE SET
  "quiz_id" = EXCLUDED."quiz_id", "order_index" = EXCLUDED."order_index",
  "type" = EXCLUDED."type", "prompt" = EXCLUDED."prompt",
  "visual_media_id" = EXCLUDED."visual_media_id", "audio_media_id" = EXCLUDED."audio_media_id",
  "answer_explanation" = EXCLUDED."answer_explanation",
  "background_media_id" = EXCLUDED."background_media_id",
  "background_gradient" = EXCLUDED."background_gradient",
  "background_style" = EXCLUDED."background_style", "text_tone" = EXCLUDED."text_tone",
  "text_outline" = EXCLUDED."text_outline", "time_limit_s" = EXCLUDED."time_limit_s",
  "reveal_delay_s" = EXCLUDED."reveal_delay_s", "waveform_size" = EXCLUDED."waveform_size",
  "media_position" = EXCLUDED."media_position", "media_style" = EXCLUDED."media_style",
  "hint" = EXCLUDED."hint", "fifty" = EXCLUDED."fifty",
  "timer_after_media" = EXCLUDED."timer_after_media", "points_mode" = EXCLUDED."points_mode",
  "scoring" = EXCLUDED."scoring", "numeric_value" = EXCLUDED."numeric_value",
  "numeric_tolerance" = EXCLUDED."numeric_tolerance", "multi_select" = EXCLUDED."multi_select",
  "updated_at" = EXCLUDED."updated_at";

-- The slides: each anchored to the question that follows it, or to the end.
DELETE FROM "slide" WHERE "id" NOT IN (SELECT "id" FROM "step" WHERE "type" = 'slide');

WITH "placed" AS (
  SELECT st.*, (
    SELECT q."id" FROM "step" q
    WHERE q."quiz_id" = st."quiz_id" AND q."type" <> 'slide' AND q."order_index" > st."order_index"
    ORDER BY q."order_index" LIMIT 1
  ) AS "before_id"
  FROM "step" st WHERE st."type" = 'slide'
)
INSERT INTO "slide" ("id", "quiz_id", "before_question_id", "order_index", "blocks", "media_id",
  "image_media_id", "video_media_id", "media_position", "media_style", "video_loop",
  "video_sound", "audio_media_id", "waveform_size", "gradient", "background_style",
  "display_delay_s", "text_tone", "text_outline", "created_at", "updated_at")
SELECT s."id", s."quiz_id", s."before_id",
  (row_number() OVER (PARTITION BY s."quiz_id", s."before_id" ORDER BY s."order_index") - 1)::int,
  COALESCE(s."blocks", '[]'::jsonb), s."background_media_id", img."visual_media_id",
  vid."visual_media_id", s."media_position",
  NULLIF(COALESCE(img."data", vid."data" - 'loop' - 'sound'), '{}'::jsonb),
  COALESCE((vid."data"->>'loop')::boolean, true), COALESCE((vid."data"->>'sound')::boolean, true),
  au."audio_media_id", COALESCE(au."data"->>'waveformSize', 'hidden')::"WaveformSize",
  s."background_gradient", s."background_style", (s."config"->>'displayDelayS')::int,
  s."text_tone", s."text_outline", s."created_at", s."updated_at"
FROM "placed" s
LEFT JOIN "step_element" img ON img."step_id" = s."id" AND img."kind" = 'image'
LEFT JOIN "step_element" vid ON vid."step_id" = s."id" AND vid."kind" = 'video'
LEFT JOIN "step_element" au ON au."step_id" = s."id" AND au."kind" = 'audio'
ON CONFLICT ("id") DO UPDATE SET
  "quiz_id" = EXCLUDED."quiz_id", "before_question_id" = EXCLUDED."before_question_id",
  "order_index" = EXCLUDED."order_index", "blocks" = EXCLUDED."blocks",
  "media_id" = EXCLUDED."media_id", "image_media_id" = EXCLUDED."image_media_id",
  "video_media_id" = EXCLUDED."video_media_id", "media_position" = EXCLUDED."media_position",
  "media_style" = EXCLUDED."media_style", "video_loop" = EXCLUDED."video_loop",
  "video_sound" = EXCLUDED."video_sound", "audio_media_id" = EXCLUDED."audio_media_id",
  "waveform_size" = EXCLUDED."waveform_size", "gradient" = EXCLUDED."gradient",
  "background_style" = EXCLUDED."background_style",
  "display_delay_s" = EXCLUDED."display_delay_s", "text_tone" = EXCLUDED."text_tone",
  "text_outline" = EXCLUDED."text_outline", "updated_at" = EXCLUDED."updated_at";

-- The answers and the archive point to their question again.
UPDATE "answer_option" SET "question_id" = "step_id"
  WHERE "question_id" IS DISTINCT FROM "step_id" AND "step_id" IN (SELECT "id" FROM "question");
UPDATE "accepted_answer" SET "question_id" = "step_id"
  WHERE "question_id" IS DISTINCT FROM "step_id" AND "step_id" IN (SELECT "id" FROM "question");
UPDATE "answer_log" SET "question_id" = "step_id"
  WHERE "step_id" IS NOT NULL AND "question_id" IS DISTINCT FROM "step_id";
UPDATE "question_result_stat" SET "question_id" = "step_id"
  WHERE "step_id" IS NOT NULL AND "question_id" IS DISTINCT FROM "step_id";

ALTER TABLE "answer_option" ALTER COLUMN "step_id" DROP NOT NULL;
ALTER TABLE "answer_option" ALTER COLUMN "question_id" SET NOT NULL;
ALTER TABLE "accepted_answer" ALTER COLUMN "step_id" DROP NOT NULL;
ALTER TABLE "accepted_answer" ALTER COLUMN "question_id" SET NOT NULL;
