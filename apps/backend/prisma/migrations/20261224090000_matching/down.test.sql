-- Seeded once migrated: two matches (one with a picture, a sound hint and an explanation), a choice.
INSERT INTO "user" (id, oidc_subject, display_name, updated_at)
VALUES ('RBMUSER0000000000000000000', 'rollback-matching', 'Ann', now());
INSERT INTO media_asset (id, owner_id, kind, url, mime, size_bytes) VALUES
  ('RBMI1000000000000000000000', 'RBMUSER0000000000000000000', 'image', '/m/RBMI1', 'image/png', 1);
INSERT INTO quiz (id, owner_id, title, question_count, updated_at)
VALUES ('RBMQUIZ0000000000000000000', 'RBMUSER0000000000000000000', 'Pairs', 3, now());
INSERT INTO step (id, quiz_id, order_index, type, prompt, item, config, updated_at) VALUES
  ('RBMQ1000000000000000000000', 'RBMQUIZ0000000000000000000', 0, 'matching', 'Capitals?', '<qti-assessment-item/>', '{"timeLimitS": 45, "scoring": "partial"}', now()),
  ('RBMQ2000000000000000000000', 'RBMQUIZ0000000000000000000', 1, 'matching', 'Authors?', '<qti-assessment-item/>', '{"timeLimitS": 45}', now()),
  ('RBMQ3000000000000000000000', 'RBMQUIZ0000000000000000000', 2, 'single_choice', 'Which?', NULL, '{"timeLimitS": 20}', now());
INSERT INTO answer_option (id, step_id, order_index, text, color, shape) VALUES
  ('RBMO1000000000000000000000', 'RBMQ1000000000000000000000', 0, 'France', 'green', 'square'),
  ('RBMO2000000000000000000000', 'RBMQ1000000000000000000000', 1, 'Italy', 'red', 'triangle'),
  ('RBMO3000000000000000000000', 'RBMQ2000000000000000000000', 0, 'Emma', 'green', 'square');
INSERT INTO step_element (id, step_id, kind, order_index, offset_s, data, visual_media_id) VALUES
  ('RBME1000000000000000000000', 'RBMQ1000000000000000000000', 'image', 0, NULL, '{}', 'RBMI1000000000000000000000'),
  ('RBME2000000000000000000000', 'RBMQ1000000000000000000000', 'hint', 3, 5, '{"text": "South", "penaltyPct": 20}', NULL),
  ('RBME3000000000000000000000', 'RBMQ1000000000000000000000', 'explanation', 5, NULL, '{"text": "Why"}', NULL);
-- after down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM step WHERE type = 'matching') THEN
    RAISE EXCEPTION 'a type the older release does not know is left';
  END IF;
  IF (SELECT blocks->0->>'md' FROM step WHERE id = 'RBMQ1000000000000000000000' AND type = 'slide' AND prompt = '')
     IS DISTINCT FROM 'Capitals?' THEN
    RAISE EXCEPTION 'the slide does not say the question';
  END IF;
  IF EXISTS (SELECT 1 FROM answer_option WHERE step_id = 'RBMQ1000000000000000000000') THEN
    RAISE EXCEPTION 'the slide has answers';
  END IF;
  IF (SELECT string_agg(kind, ',') FROM step_element WHERE step_id = 'RBMQ1000000000000000000000') <> 'image' THEN
    RAISE EXCEPTION 'the slide does not keep its picture alone';
  END IF;
  IF (SELECT question_count FROM quiz WHERE id = 'RBMQUIZ0000000000000000000') <> 1 THEN
    RAISE EXCEPTION 'the quiz counts questions the older release does not have';
  END IF;
END $$;
-- The older release edits the second slide meanwhile (before the step model, in its own table).
UPDATE step SET blocks = '[{"type": "text", "id": "question", "md": "Edited"}]' WHERE id = 'RBMQ2000000000000000000000';
UPDATE slide SET blocks = '[{"type": "text", "id": "question", "md": "Edited"}]' WHERE id = 'RBMQ2000000000000000000000';
-- after up again
DO $$
BEGIN
  IF (SELECT prompt || (config->>'scoring') || item FROM step
      WHERE id = 'RBMQ1000000000000000000000' AND type = 'matching' AND blocks IS NULL)
     IS DISTINCT FROM 'Capitals?partial<qti-assessment-item/>' THEN
    RAISE EXCEPTION 'the question set aside did not come back';
  END IF;
  IF (SELECT string_agg(text || color, ',' ORDER BY order_index) FROM answer_option
      WHERE step_id = 'RBMQ1000000000000000000000') IS DISTINCT FROM 'Francegreen,Italyred' THEN
    RAISE EXCEPTION 'its answers did not come back';
  END IF;
  IF (SELECT string_agg(kind, ',' ORDER BY order_index) FROM step_element
      WHERE step_id = 'RBMQ1000000000000000000000') IS DISTINCT FROM 'image,hint,explanation' THEN
    RAISE EXCEPTION 'its elements did not come back';
  END IF;
  IF (SELECT type || (blocks->0->>'md') FROM step WHERE id = 'RBMQ2000000000000000000000') IS DISTINCT FROM 'slideEdited' THEN
    RAISE EXCEPTION 'a slide edited on the older release was overwritten';
  END IF;
  IF (SELECT question_count FROM quiz WHERE id = 'RBMQUIZ0000000000000000000') <> 2 THEN
    RAISE EXCEPTION 'the quiz does not count the question that came back';
  END IF;
END $$;
