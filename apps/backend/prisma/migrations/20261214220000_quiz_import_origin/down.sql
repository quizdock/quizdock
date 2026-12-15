-- Back to a release that keeps no trace of an import (SPECIFICATIONS-ROLLBACK §3): nothing to undo.
-- The two columns and their index stay, which that release never reads. A quiz it imports has
-- none; a quiz it edits no longer matches its fingerprint, so an upgrade again reads it right.
SELECT 1;
