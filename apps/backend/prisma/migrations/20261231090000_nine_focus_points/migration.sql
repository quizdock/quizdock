-- Where a picture is cropped around: nine places instead of five, and a background's too.
-- Nothing to add: both are settings inside a style (JSON).
-- Run again after a rollback (down.sql): the places set aside come back on the styles
-- still where the rollback left them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'step' AND column_name = 'background_focus_ghost') THEN
    UPDATE "step" SET "background_style" = "background_style" || jsonb_build_object('focus', "background_focus_ghost")
    WHERE "background_focus_ghost" IS NOT NULL AND jsonb_typeof("background_style") = 'object';
    ALTER TABLE "step" DROP COLUMN "background_focus_ghost";
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'step' AND column_name = 'media_focus_ghost') THEN
    UPDATE "step_element" e SET "data" = e."data" || jsonb_build_object('focus', s."media_focus_ghost")
    FROM "step" s
    WHERE s."id" = e."step_id" AND e."kind" IN ('image', 'video')
      AND e."data"->>'focus' = split_part(s."media_focus_ghost", ' ', 1);
    ALTER TABLE "step" DROP COLUMN "media_focus_ghost";
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'instance_setting' AND column_name = 'focus_ghost') THEN
    UPDATE "instance_setting" SET "value" =
      jsonb_set("value"::jsonb, '{showcase,picture,style,focus}', to_jsonb("focus_ghost"))::text
    WHERE "key" = 'look.interface' AND "focus_ghost" IS NOT NULL
      AND jsonb_typeof("value"::jsonb #> '{showcase,picture,style}') = 'object';
    ALTER TABLE "instance_setting" DROP COLUMN "focus_ghost";
  END IF;
END $$;
