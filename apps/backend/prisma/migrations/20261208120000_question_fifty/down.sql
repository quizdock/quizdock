-- Back to a release without the 50:50 (SPECIFICATIONS-ROLLBACK §3): nothing to undo. The columns
-- stay, which that release never reads; an upgrade again finds the 50:50s there. A question that
-- release saved meanwhile lost its struck answers: its 50:50 then strikes none, and is not played.
SELECT 1;
