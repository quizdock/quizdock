-- Back to a release without the zones (SPECIFICATIONS-ROLLBACK §3): nothing to undo. The column
-- stays, which that release never reads. A slide with a layout keeps the blocks that layout lays
-- out, so that release draws and edits it as a slide of blocks. Edited there, its blocks are no
-- longer its layout's: an upgrade again reads it as a slide of blocks, its layout left aside.
SELECT 1;
