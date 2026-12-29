-- Back to a release without likes (SPECIFICATIONS-ROLLBACK §3): nothing to undo. The table stays, which
-- that release never reads: its tokens are the only way to withdraw a like.
SELECT 1;
