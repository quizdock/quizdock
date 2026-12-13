-- Who hears and the loudness target are the room's settings (SPECIFICATIONS-MEDIA §11): the
-- quiz's defaults and the per-question and per-slide overrides are no longer read nor written.
-- Their columns stay, marked `@deprecated` in the schema, for a release that still reads them
-- (SPECIFICATIONS-ROLLBACK §3); a later release drops them. Nothing to change here.
SELECT 1;
