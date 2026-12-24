-- Back to a release before the questions' items (SPECIFICATIONS-ROLLBACK §3). Both columns stay
-- as ghosts that release never reads; its own columns were written all along, and are up to date.
-- The items are emptied: that release edits the questions without them, and a stale one would
-- undo its edits on an upgrade again. The application writes them again from the columns then.
-- Nothing is lost: an item says nothing its question's columns do not.
UPDATE "step" SET "item" = NULL WHERE "item" IS NOT NULL;
