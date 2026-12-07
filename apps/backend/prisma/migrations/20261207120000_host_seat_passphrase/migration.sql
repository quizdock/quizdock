-- The host seat locked by a passphrase (local mode): its hash, null when not locked.
ALTER TABLE "host_seat" ADD COLUMN IF NOT EXISTS "passphrase_hash" TEXT;
