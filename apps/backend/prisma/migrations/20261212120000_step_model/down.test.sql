-- Seeded once migrated, as the step model writes: a slide, a question with every element
-- (a picture revealed, a sound, a hint with a picture and a sound, a 50:50, an explanation),
-- a numeric question, a closing slide with a video played once.
INSERT INTO "user" (id, oidc_subject, display_name, updated_at)
VALUES ('RBSUSER0000000000000000000', 'rollback-steps', 'Ann', now());
INSERT INTO quiz (id, owner_id, title, updated_at)
VALUES ('RBSQUIZ0000000000000000000', 'RBSUSER0000000000000000000', 'Steps', now());
INSERT INTO media_asset (id, owner_id, url, mime, size_bytes, kind) VALUES
  ('RBSIMG00000000000000000000', 'RBSUSER0000000000000000000', '/m/i', 'image/webp', 1, 'image'),
  ('RBSSND00000000000000000000', 'RBSUSER0000000000000000000', '/m/s', 'audio/mpeg', 1, 'audio'),
  ('RBSVID00000000000000000000', 'RBSUSER0000000000000000000', '/m/v', 'video/mp4', 1, 'video');
INSERT INTO step (id, quiz_id, order_index, type, prompt, media_position, config, blocks, updated_at, layout) VALUES
  ('RBSS1000000000000000000000', 'RBSQUIZ0000000000000000000', 0, 'slide', '', 'behind',
    '{"displayDelayS": 8}', '[]', now(), NULL),
  ('RBSQ1000000000000000000000', 'RBSQUIZ0000000000000000000', 1, 'single_choice', 'Which?', 'left',
    '{"timeLimitS": 25, "pointsMode": "double", "scoring": "standard", "multiSelect": false}', NULL, now(), 'quizdock.question'),
  ('RBSQ2000000000000000000000', 'RBSQUIZ0000000000000000000', 2, 'numeric', 'How many?', 'bottom',
    '{"timeLimitS": 20, "scoring": "closest", "numericValue": 12.5, "numericTolerance": 1}', NULL, now(), NULL),
  ('RBSS2000000000000000000000', 'RBSQUIZ0000000000000000000', 3, 'slide', '', 'behind',
    '{}', '[]', now(), NULL);
INSERT INTO step_element (id, step_id, kind, order_index, offset_s, data, visual_media_id, audio_media_id) VALUES
  ('RBSE1000000000000000000000', 'RBSQ1000000000000000000000', 'image', 0, NULL, '{"fit": "cover"}', 'RBSIMG00000000000000000000', NULL),
  ('RBSE2000000000000000000000', 'RBSQ1000000000000000000000', 'audio', 1, NULL, '{"waveformSize": "L"}', NULL, 'RBSSND00000000000000000000'),
  ('RBSE3000000000000000000000', 'RBSQ1000000000000000000000', 'reveal', 2, NULL, '{"revealS": 6}', NULL, NULL),
  ('RBSE4000000000000000000000', 'RBSQ1000000000000000000000', 'hint', 3, 5, '{"text": "Look", "penaltyPct": 30}', 'RBSIMG00000000000000000000', 'RBSSND00000000000000000000'),
  ('RBSE5000000000000000000000', 'RBSQ1000000000000000000000', 'fifty', 4, 3, '{"penaltyPct": 25}', NULL, NULL),
  ('RBSE6000000000000000000000', 'RBSQ1000000000000000000000', 'explanation', 5, NULL, '{"text": "Because"}', NULL, NULL),
  ('RBSE7000000000000000000000', 'RBSS2000000000000000000000', 'video', 0, NULL, '{"loop": false, "sound": true}', 'RBSVID00000000000000000000', NULL);
INSERT INTO answer_option (id, step_id, order_index, text, color, shape, is_correct, struck) VALUES
  ('RBSO1000000000000000000000', 'RBSQ1000000000000000000000', 0, 'A', 'green', 'circle', true, false),
  ('RBSO2000000000000000000000', 'RBSQ1000000000000000000000', 1, 'B', 'red', 'square', false, true);
-- after down
DO $$
DECLARE q question%ROWTYPE;
BEGIN
  SELECT * INTO q FROM question WHERE id = 'RBSQ1000000000000000000000';
  IF q.order_index <> 0 OR q.time_limit_s <> 25 OR q.points_mode <> 'double'
    OR q.media_position <> 'left' OR q.visual_media_id <> 'RBSIMG00000000000000000000'
    OR q.audio_media_id <> 'RBSSND00000000000000000000' OR q.waveform_size <> 'L'
    OR q.answer_explanation <> 'Because'
    OR q.media_style <> '{"fit": "cover", "revealS": 6}'::jsonb
    OR q.hint <> '{"text": "Look", "afterS": 5, "penaltyPct": 30,
      "imageMediaId": "RBSIMG00000000000000000000", "audioMediaId": "RBSSND00000000000000000000"}'::jsonb
    OR q.fifty <> '{"afterS": 3, "penaltyPct": 25}'::jsonb THEN
    RAISE EXCEPTION 'the question with every element did not come back as it was: %', row_to_json(q);
  END IF;
  SELECT * INTO q FROM question WHERE id = 'RBSQ2000000000000000000000';
  IF q.order_index <> 1 OR q.numeric_value <> 12.5 OR q.scoring <> 'closest' THEN
    RAISE EXCEPTION 'the numeric question did not come back: %', row_to_json(q);
  END IF;
  IF (SELECT before_question_id FROM slide WHERE id = 'RBSS1000000000000000000000')
      IS DISTINCT FROM 'RBSQ1000000000000000000000'
    OR (SELECT display_delay_s FROM slide WHERE id = 'RBSS1000000000000000000000') <> 8 THEN
    RAISE EXCEPTION 'the opening slide is not before the first question';
  END IF;
  IF (SELECT before_question_id IS NOT NULL OR video_loop OR video_media_id IS NULL
      FROM slide WHERE id = 'RBSS2000000000000000000000') THEN
    RAISE EXCEPTION 'the closing slide did not keep its video played once, at the end';
  END IF;
  IF EXISTS (SELECT 1 FROM answer_option
      WHERE step_id = 'RBSQ1000000000000000000000' AND question_id IS DISTINCT FROM step_id) THEN
    RAISE EXCEPTION 'an answer does not point to its question';
  END IF;
END $$;
-- The older release meanwhile: a question edited, one added with its answer, a slide removed.
UPDATE question SET prompt = 'How many, edited?' WHERE id = 'RBSQ2000000000000000000000';
INSERT INTO question (id, quiz_id, order_index, type, prompt, updated_at)
VALUES ('RBSQ3000000000000000000000', 'RBSQUIZ0000000000000000000', 2, 'true_false', 'True?', now());
INSERT INTO answer_option (id, question_id, order_index, text, color, shape, is_correct)
VALUES ('RBSO3000000000000000000000', 'RBSQ3000000000000000000000', 0, 'True', 'green', 'circle', true);
DELETE FROM slide WHERE id = 'RBSS1000000000000000000000';
-- after up again
DO $$
BEGIN
  IF (SELECT prompt FROM step WHERE id = 'RBSQ2000000000000000000000') <> 'How many, edited?' THEN
    RAISE EXCEPTION 'an edit made on the older release was lost';
  END IF;
  IF EXISTS (SELECT 1 FROM step WHERE id = 'RBSS1000000000000000000000') THEN
    RAISE EXCEPTION 'a slide removed on the older release came back';
  END IF;
  IF (SELECT string_agg(id, ',' ORDER BY order_index) FROM step
      WHERE quiz_id = 'RBSQUIZ0000000000000000000')
    <> 'RBSQ1000000000000000000000,RBSQ2000000000000000000000,RBSQ3000000000000000000000,RBSS2000000000000000000000' THEN
    RAISE EXCEPTION 'the sequence is not the older release''s';
  END IF;
  IF (SELECT step_id FROM answer_option WHERE id = 'RBSO3000000000000000000000')
      IS DISTINCT FROM 'RBSQ3000000000000000000000' THEN
    RAISE EXCEPTION 'an answer added on the older release does not point to its step';
  END IF;
  IF (SELECT offset_s FROM step_element WHERE step_id = 'RBSQ1000000000000000000000' AND kind = 'hint') <> 5
    OR (SELECT audio_media_id FROM step_element WHERE step_id = 'RBSQ1000000000000000000000' AND kind = 'hint')
      IS DISTINCT FROM 'RBSSND00000000000000000000'
    OR (SELECT data->>'loop' FROM step_element WHERE step_id = 'RBSS2000000000000000000000' AND kind = 'video') <> 'false' THEN
    RAISE EXCEPTION 'the elements did not come back as they were';
  END IF;
  IF (SELECT layout FROM step WHERE id = 'RBSQ1000000000000000000000') IS DISTINCT FROM 'quizdock.question' THEN
    RAISE EXCEPTION 'a step lost the layout the older release never held';
  END IF;
END $$;
