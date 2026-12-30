-- The likes hosts give to the community store's quizzes.
-- Replayable: a rollback leaves the table in place (down.sql).
CREATE TABLE IF NOT EXISTS "store_like" (
    "user_id" CHAR(26) NOT NULL,
    "registry" TEXT NOT NULL,
    "quiz_id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "liked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(6),

    CONSTRAINT "store_like_pkey" PRIMARY KEY ("user_id", "registry", "quiz_id"),
    CONSTRAINT "store_like_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
