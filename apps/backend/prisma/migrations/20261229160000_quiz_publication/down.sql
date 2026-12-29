-- Back to a release without the Publish window (SPECIFICATIONS-ROLLBACK §3): nothing to undo.
-- The columns stay, which that release never reads; an upgrade finds each quiz as it was left.
SELECT 1;
