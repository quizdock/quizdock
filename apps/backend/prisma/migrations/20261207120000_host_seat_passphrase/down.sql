-- Back to a release without the seat lock (SPECIFICATIONS-ROLLBACK §3): the column stays,
-- which that release never reads, but its hashes go. That release hands the seat over
-- without knowing of them: a hash left there would lock the next holder, once upgraded
-- again, behind the passphrase of the one before.
UPDATE "host_seat" SET "passphrase_hash" = NULL;
