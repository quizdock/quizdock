-- Seeded once migrated: a theme in Onest with settings, one with settings alone, a look.
INSERT INTO "user" (id, oidc_subject, display_name, updated_at)
VALUES ('RBTUSER0000000000000000000', 'rollback-typography', 'Ann', now());
INSERT INTO theme (id, owner_id, name, parent, overrides, accessibility, updated_at) VALUES
  ('RBTT1000000000000000000000', 'RBTUSER0000000000000000000', 'One', 'sober', '{"accent": "#112233", "font": {"builtin": "onest"}, "typography": {"sizeAdjust": 110}}', '{}', now()),
  ('RBTT2000000000000000000000', 'RBTUSER0000000000000000000', 'Two', 'kids', '{"typography": {"leading": 120}}', '{}', now());
INSERT INTO instance_setting (key, value, updated_by)
VALUES ('look.interface', '{"primary": "#2b62ef", "font": {"builtin": "onest"}, "typography": {"tracking": 2}}', 'Ann')
ON CONFLICT (key) DO UPDATE SET value = (instance_setting.value::jsonb || EXCLUDED.value::jsonb)::text;
-- after down
DO $$
BEGIN
  IF (SELECT overrides FROM theme WHERE id = 'RBTT1000000000000000000000')
     IS DISTINCT FROM '{"accent": "#112233", "font": {"builtin": "inter"}}'::jsonb THEN
    RAISE EXCEPTION 'a theme keeps what the older release refuses';
  END IF;
  IF (SELECT overrides FROM theme WHERE id = 'RBTT2000000000000000000000') IS DISTINCT FROM '{}'::jsonb THEN
    RAISE EXCEPTION 'a theme keeps settings the older release refuses';
  END IF;
  IF (SELECT value::jsonb - 'showcase' FROM instance_setting WHERE key = 'look.interface')
     IS DISTINCT FROM '{"primary": "#2b62ef", "font": {"builtin": "inter"}}'::jsonb THEN
    RAISE EXCEPTION 'the look keeps what the older release refuses';
  END IF;
END $$;
-- after up again
DO $$
BEGIN
  IF (SELECT overrides FROM theme WHERE id = 'RBTT1000000000000000000000')
     IS DISTINCT FROM '{"accent": "#112233", "font": {"builtin": "onest"}, "typography": {"sizeAdjust": 110}}'::jsonb THEN
    RAISE EXCEPTION 'the theme did not find its font and settings again';
  END IF;
  IF (SELECT overrides FROM theme WHERE id = 'RBTT2000000000000000000000')
     IS DISTINCT FROM '{"typography": {"leading": 120}}'::jsonb THEN
    RAISE EXCEPTION 'the theme did not find its settings again';
  END IF;
  IF (SELECT value::jsonb - 'showcase' FROM instance_setting WHERE key = 'look.interface')
     IS DISTINCT FROM '{"primary": "#2b62ef", "font": {"builtin": "onest"}, "typography": {"tracking": 2}}'::jsonb THEN
    RAISE EXCEPTION 'the look did not find its font and settings again';
  END IF;
END $$;
