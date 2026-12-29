-- Back to a release that knows no selection of the store (SPECIFICATIONS-ROLLBACK §3): nothing to undo.
-- The columns stay, which that release never reads; it deletes no media while they are there (newerData).
SELECT 1;
