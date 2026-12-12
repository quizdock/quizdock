-- Back to a release without the saved music settings (SPECIFICATIONS-ROLLBACK §3): nothing to
-- undo. The table stays, which that release never reads; its rows go with their owner (the
-- foreign key cascades), so that release still deletes a user. An upgrade again finds them there.
SELECT 1;
