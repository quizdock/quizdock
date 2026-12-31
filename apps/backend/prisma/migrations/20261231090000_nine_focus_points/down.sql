-- Back to a release with five crop points, and none for a background (SPECIFICATIONS-ROLLBACK §3).
-- Mapped: a picture's corner → its row (top left → top); a background's place → its centre,
-- and so the interface's showcase picture; each kept aside for an upgrade again.
-- A theme keeps its own: that release ignores it.
ALTER TABLE "step" ADD COLUMN IF NOT EXISTS "background_focus_ghost" TEXT;
UPDATE "step" SET "background_focus_ghost" = "background_style"->>'focus',
  "background_style" = "background_style" - 'focus'
WHERE jsonb_typeof("background_style") = 'object' AND "background_style" ? 'focus';

-- On the step: a release before the step model has its elements made again.
ALTER TABLE "step" ADD COLUMN IF NOT EXISTS "media_focus_ghost" TEXT;
UPDATE "step" s SET "media_focus_ghost" = e."data"->>'focus'
FROM "step_element" e
WHERE e."step_id" = s."id" AND e."kind" IN ('image', 'video') AND e."data"->>'focus' LIKE '% %';
UPDATE "step_element" SET
  "data" = "data" || jsonb_build_object('focus', split_part("data"->>'focus', ' ', 1))
WHERE "kind" IN ('image', 'video') AND "data"->>'focus' LIKE '% %';

ALTER TABLE "instance_setting" ADD COLUMN IF NOT EXISTS "focus_ghost" TEXT;
UPDATE "instance_setting" SET
  "focus_ghost" = "value"::jsonb #>> '{showcase,picture,style,focus}',
  "value" = ("value"::jsonb #- '{showcase,picture,style,focus}')::text
WHERE "key" = 'look.interface' AND "value"::jsonb #>> '{showcase,picture,style,focus}' IS NOT NULL;
