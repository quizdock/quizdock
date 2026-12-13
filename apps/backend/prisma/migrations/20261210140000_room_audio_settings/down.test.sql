-- Seeded once migrated: a quiz as it was set before the upgrade.

INSERT INTO "user" (id, oidc_subject, display_name, updated_at)
VALUES ('RBAUSER0000000000000000000', 'rollback-audio', 'Ann', now());
INSERT INTO quiz (id, owner_id, title, updated_at, loudness_target_lufs, audio_target)
VALUES ('RBAQUIZ0000000000000000000', 'RBAUSER0000000000000000000', 'Audio', now(), -23, 'everyone');

-- after down
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM quiz WHERE id = 'RBAQUIZ0000000000000000000'
      AND loudness_target_lufs = -23 AND audio_target = 'everyone'
  ) THEN
    RAISE EXCEPTION 'the quiz lost its loudness target or its audio target';
  END IF;
END $$;

-- after up again
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM quiz WHERE id = 'RBAQUIZ0000000000000000000'
      AND loudness_target_lufs = -23 AND audio_target = 'everyone'
  ) THEN
    RAISE EXCEPTION 'the quiz lost its loudness target or its audio target';
  END IF;
END $$;
