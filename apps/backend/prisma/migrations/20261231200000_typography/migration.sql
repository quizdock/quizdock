-- How a font is set (its size in its line, its lines, its letters, its weights), and a font more.
-- Nothing to add: both are settings inside a theme's overrides and the look (JSON).
-- Run again after a rollback (down.sql): what was set aside comes back, on a theme or a look
-- whose font nobody changed meanwhile.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'theme' AND column_name = 'typography_ghost') THEN
    UPDATE "theme" SET "overrides" = "overrides" || "typography_ghost"
    WHERE "typography_ghost" IS NOT NULL
      AND (NOT "typography_ghost" ? 'font' OR "overrides"->'font' = '{"builtin": "inter"}'::jsonb);
    ALTER TABLE "theme" DROP COLUMN "typography_ghost";
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'instance_setting' AND column_name = 'typography_ghost') THEN
    UPDATE "instance_setting" SET "value" = ("value"::jsonb || "typography_ghost")::text
    WHERE "key" = 'look.interface' AND "typography_ghost" IS NOT NULL
      AND (NOT "typography_ghost" ? 'font' OR "value"::jsonb->'font' = '{"builtin": "inter"}'::jsonb);
    ALTER TABLE "instance_setting" DROP COLUMN "typography_ghost";
  END IF;
END $$;
