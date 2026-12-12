-- A step's zones (SPECIFICATIONS-STEP-MODEL §5): what the named places of its layout hold.
-- A slide that takes a layout stores it with its zones; its blocks are those the layout
-- lays out, written with them.
ALTER TABLE "step" ADD COLUMN IF NOT EXISTS "zones" JSONB;
