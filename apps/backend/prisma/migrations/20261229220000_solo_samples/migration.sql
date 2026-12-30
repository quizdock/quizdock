-- The shipped samples on the home page (SOLO_SAMPLES) are for new installations: one that has an account
-- already keeps the home page it had, until an administrator turns them on.
-- Replayable: a choice already made, and samples already offered, are left as they are.
INSERT INTO "instance_setting" ("key", "value", "updated_by")
SELECT 'SOLO_SAMPLES', 'unlisted', 'QuizDock'
WHERE EXISTS (SELECT 1 FROM "user")
  AND NOT EXISTS (SELECT 1 FROM "quiz" WHERE "store_source" LIKE 'sample:%')
ON CONFLICT ("key") DO NOTHING;
