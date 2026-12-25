-- Matching (SPECIFICATIONS-ANSWER-MODEL §8 quinquies): a question whose options go in pairs.
-- Nothing to add: a step's type is a text, and the pairs' other side is in its item.
-- Run again after a rollback (down.sql): the questions set aside come back, those still the
-- slide it left, with what they held then. One edited since stays the slide it became.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'step' AND column_name = 'matching_ghost') THEN
    CREATE TEMP TABLE "matching_back" ON COMMIT DROP AS
      SELECT "id", "quiz_id", "matching_ghost" AS g FROM "step"
      WHERE "matching_ghost" IS NOT NULL AND "type" = 'slide'
        AND "blocks" IS NOT DISTINCT FROM ("matching_ghost"->'left');

    UPDATE "step" s SET "type" = b.g->>'type', "prompt" = b.g->>'prompt', "item" = b.g->>'item',
      "config" = b.g->'config', "blocks" = NULL
    FROM "matching_back" b WHERE s."id" = b."id";

    INSERT INTO "answer_option" ("id", "step_id", "order_index", "text", "color", "shape")
    SELECT o."id", b."id", o."order_index", o."text", o."color", o."shape"
    FROM "matching_back" b
    CROSS JOIN LATERAL jsonb_populate_recordset(NULL::"answer_option", b.g->'options') o;

    -- A media deleted meanwhile leaves its hint without it, and one that held nothing else goes.
    INSERT INTO "step_element" ("id", "step_id", "kind", "order_index", "anchor", "offset_s", "data",
      "visual_media_id", "audio_media_id")
    SELECT e."id", b."id", e."kind", e."order_index", e."anchor", e."offset_s", e."data", v."id", a."id"
    FROM "matching_back" b
    CROSS JOIN LATERAL jsonb_populate_recordset(NULL::"step_element", b.g->'elements') e
    LEFT JOIN "media_asset" v ON v."id" = e."visual_media_id"
    LEFT JOIN "media_asset" a ON a."id" = e."audio_media_id"
    WHERE e."kind" <> 'hint' OR v."id" IS NOT NULL OR a."id" IS NOT NULL
      OR COALESCE(e."data"->>'text', '') <> '';

    UPDATE "quiz" q SET "question_count" = "question_count" + n."count"
    FROM (SELECT "quiz_id", count(*)::int AS "count" FROM "matching_back" GROUP BY "quiz_id") n
    WHERE q."id" = n."quiz_id";

    ALTER TABLE "step" DROP COLUMN "matching_ghost";
  END IF;
END $$;
