-- Back to a release that does not set a font, nor knows Onest (SPECIFICATIONS-ROLLBACK §3): it
-- refuses a theme or a look that names them.
-- Mapped: Onest → Inter, the closest it has; the settings kept aside for an upgrade again.
ALTER TABLE "theme" ADD COLUMN IF NOT EXISTS "typography_ghost" JSONB;
UPDATE "theme" SET "typography_ghost" =
    jsonb_strip_nulls(jsonb_build_object('typography', "overrides"->'typography',
      'font', CASE WHEN "overrides" #>> '{font,builtin}' = 'onest' THEN "overrides"->'font' END))
WHERE "overrides" ? 'typography' OR "overrides" #>> '{font,builtin}' = 'onest';
UPDATE "theme" SET "overrides" = "overrides" - 'typography' WHERE "overrides" ? 'typography';
UPDATE "theme" SET "overrides" = jsonb_set("overrides", '{font}', '{"builtin": "inter"}')
WHERE "overrides" #>> '{font,builtin}' = 'onest';

ALTER TABLE "instance_setting" ADD COLUMN IF NOT EXISTS "typography_ghost" JSONB;
UPDATE "instance_setting" SET "typography_ghost" =
    jsonb_strip_nulls(jsonb_build_object('typography', "value"::jsonb->'typography',
      'font', CASE WHEN "value"::jsonb #>> '{font,builtin}' = 'onest' THEN "value"::jsonb->'font' END))
WHERE "key" = 'look.interface'
  AND ("value"::jsonb ? 'typography' OR "value"::jsonb #>> '{font,builtin}' = 'onest');
UPDATE "instance_setting" SET "value" = ("value"::jsonb - 'typography')::text
WHERE "key" = 'look.interface' AND "value"::jsonb ? 'typography';
UPDATE "instance_setting" SET "value" = jsonb_set("value"::jsonb, '{font}', '{"builtin": "inter"}')::text
WHERE "key" = 'look.interface' AND "value"::jsonb #>> '{font,builtin}' = 'onest';
