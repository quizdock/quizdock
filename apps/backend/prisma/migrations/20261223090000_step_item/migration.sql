-- A question's QTI 3 item beside its columns (SPECIFICATIONS-ANSWER-MODEL §8 bis), and the
-- credit an answer earned in the log.
-- Adds only: the columns the item will take over are still written. The items of the questions
-- already there are written by the application once started (`StepItemsService`), not here.
-- Replayable: a rollback leaves the columns in place (down.sql).
ALTER TABLE "step" ADD COLUMN IF NOT EXISTS "item" TEXT;
ALTER TABLE "answer_log" ADD COLUMN IF NOT EXISTS "credit" DECIMAL(6,5);

-- A right answer earned it all. A wrong one may have earned a part, which the log did not say: left unknown.
UPDATE "answer_log" SET "credit" = 1 WHERE "is_correct" AND "credit" IS NULL;
