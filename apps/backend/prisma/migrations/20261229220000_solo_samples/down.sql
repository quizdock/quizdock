-- Back to a release without the samples on the home page (SPECIFICATIONS-ROLLBACK §3): it does not read the
-- setting, but would list the quizzes. They are kept, off the list; an upgrade puts them back.
UPDATE "quiz" SET "solo_listed" = false WHERE "store_source" LIKE 'sample:%';
