-- Back to a release that does not know the matching question (SPECIFICATIONS-ROLLBACK §3).
-- Mapped: matching → a slide with the question's text; its picture, its sound and its
-- background stay on it. What only a question holds (its pairs, its time, its hint, its
-- explanation) is kept aside for an upgrade again, unless the slide is edited meanwhile.
-- The archived games keep their figures; that release shows a match's answers by their names.
ALTER TABLE "step" ADD COLUMN IF NOT EXISTS "matching_ghost" JSONB;

UPDATE "quiz" q SET "question_count" = "question_count" - n."count"
FROM (SELECT "quiz_id", count(*)::int AS "count" FROM "step" WHERE "type" = 'matching' GROUP BY "quiz_id") n
WHERE q."id" = n."quiz_id";

UPDATE "step" s SET "matching_ghost" = jsonb_build_object(
  'type', s."type", 'prompt', s."prompt", 'item', s."item", 'config', s."config",
  'left', CASE WHEN btrim(s."prompt") = '' THEN '[]'::jsonb
    ELSE jsonb_build_array(jsonb_build_object('type', 'text', 'id', 'question', 'md', s."prompt")) END,
  'options', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o."order_index")
    FROM "answer_option" o WHERE o."step_id" = s."id"), '[]'::jsonb),
  'elements', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e."order_index")
    FROM "step_element" e WHERE e."step_id" = s."id"
      AND e."kind" NOT IN ('image', 'video', 'audio')), '[]'::jsonb))
WHERE s."type" = 'matching';

DELETE FROM "answer_option" WHERE "step_id" IN (SELECT "id" FROM "step" WHERE "type" = 'matching');
DELETE FROM "step_element" WHERE "kind" NOT IN ('image', 'video', 'audio')
  AND "step_id" IN (SELECT "id" FROM "step" WHERE "type" = 'matching');

UPDATE "step" SET "type" = 'slide', "prompt" = '', "item" = NULL, "blocks" = "matching_ghost"->'left',
  "config" = '{"displayDelayS": null}'
WHERE "type" = 'matching';
