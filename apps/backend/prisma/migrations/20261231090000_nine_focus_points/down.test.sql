-- Seeded once migrated: backgrounds and pictures at corners and edges, a showcase picture.
INSERT INTO "user" (id, oidc_subject, display_name, updated_at)
VALUES ('RBFUSER0000000000000000000', 'rollback-focus', 'Ann', now());
INSERT INTO media_asset (id, owner_id, kind, url, mime, size_bytes) VALUES
  ('RBFI1000000000000000000000', 'RBFUSER0000000000000000000', 'image', '/m/RBFI1', 'image/png', 1);
INSERT INTO quiz (id, owner_id, title, question_count, updated_at)
VALUES ('RBFQUIZ0000000000000000000', 'RBFUSER0000000000000000000', 'Crops', 2, now());
INSERT INTO step (id, quiz_id, order_index, type, prompt, config, background_style, updated_at) VALUES
  ('RBFQ1000000000000000000000', 'RBFQUIZ0000000000000000000', 0, 'single_choice', 'One?', '{"timeLimitS": 20}', '{"mode": "cover", "blur": 4, "focus": "top left"}', now()),
  ('RBFQ2000000000000000000000', 'RBFQUIZ0000000000000000000', 1, 'single_choice', 'Two?', '{"timeLimitS": 20}', '{"mode": "contain"}', now());
INSERT INTO step_element (id, step_id, kind, order_index, data, visual_media_id) VALUES
  ('RBFE1000000000000000000000', 'RBFQ1000000000000000000000', 'image', 0, '{"fit": "cover", "focus": "bottom right"}', 'RBFI1000000000000000000000'),
  ('RBFE2000000000000000000000', 'RBFQ2000000000000000000000', 'image', 0, '{"fit": "cover", "focus": "left"}', 'RBFI1000000000000000000000');
INSERT INTO instance_setting (key, value, updated_by)
VALUES ('look.interface', '{"showcase": {"mode": "picture", "picture": {"image": "x", "style": {"mode": "cover", "focus": "bottom"}}}}', 'Ann')
ON CONFLICT (key) DO UPDATE SET value = (instance_setting.value::jsonb || EXCLUDED.value::jsonb)::text;
-- after down
DO $$
BEGIN
  IF (SELECT background_style FROM step WHERE id = 'RBFQ1000000000000000000000')
     IS DISTINCT FROM '{"mode": "cover", "blur": 4}'::jsonb THEN
    RAISE EXCEPTION 'a background keeps a setting the older release refuses';
  END IF;
  IF (SELECT string_agg(data->>'focus', ',' ORDER BY step_id) FROM step_element WHERE step_id LIKE 'RBFQ%')
     IS DISTINCT FROM 'bottom,left' THEN
    RAISE EXCEPTION 'a picture is not cropped at a place the older release knows';
  END IF;
  IF (SELECT value::jsonb #> '{showcase,picture,style}' FROM instance_setting WHERE key = 'look.interface')
     IS DISTINCT FROM '{"mode": "cover"}'::jsonb THEN
    RAISE EXCEPTION 'the showcase picture keeps a setting the older release refuses';
  END IF;
END $$;
-- after up again
DO $$
BEGIN
  IF (SELECT background_style->>'focus' FROM step WHERE id = 'RBFQ1000000000000000000000') IS DISTINCT FROM 'top left' THEN
    RAISE EXCEPTION 'the background did not find its place again';
  END IF;
  IF (SELECT string_agg(data->>'focus', ',' ORDER BY step_id) FROM step_element WHERE step_id LIKE 'RBFQ%')
     IS DISTINCT FROM 'bottom right,left' THEN
    RAISE EXCEPTION 'the pictures did not find their places again';
  END IF;
  IF (SELECT value::jsonb #>> '{showcase,picture,style,focus}' FROM instance_setting WHERE key = 'look.interface')
     IS DISTINCT FROM 'bottom' THEN
    RAISE EXCEPTION 'the showcase picture did not find its place again';
  END IF;
END $$;
