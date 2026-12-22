-- Seeded once migrated: a question with its item, a slide, an archived session with a partial answer.
INSERT INTO "user" (id, oidc_subject, display_name, updated_at)
VALUES ('RBIUSER0000000000000000000', 'rollback-items', 'Ann', now());
INSERT INTO quiz (id, owner_id, title, updated_at)
VALUES ('RBIQUIZ0000000000000000000', 'RBIUSER0000000000000000000', 'Items', now());
INSERT INTO step (id, quiz_id, order_index, type, prompt, item, updated_at) VALUES
  ('RBIQ1000000000000000000000', 'RBIQUIZ0000000000000000000', 0, 'single_choice', 'Which?', '<qti-assessment-item/>', now()),
  ('RBIS1000000000000000000000', 'RBIQUIZ0000000000000000000', 1, 'slide', '', NULL, now());
INSERT INTO answer_option (id, step_id, order_index, text, color, shape, is_correct) VALUES
  ('RBIO1000000000000000000000', 'RBIQ1000000000000000000000', 0, 'A', 'green', 'circle', true);
INSERT INTO game_session_log (id, quiz_id, host_id, pin, language, started_at, ended_at, retain_until)
VALUES ('RBIL1000000000000000000000', 'RBIQUIZ0000000000000000000', 'RBIUSER0000000000000000000', '123456', 'en', now(), now(), now());
INSERT INTO player_result_log (id, session_log_id, nickname, final_rank)
VALUES ('RBIP1000000000000000000000', 'RBIL1000000000000000000000', 'Bo', 1);
INSERT INTO answer_log (id, session_log_id, player_result_log_id, step_id, order_index, answer_value, is_correct, credit, response_ms, received_at)
VALUES ('RBIA1000000000000000000000', 'RBIL1000000000000000000000', 'RBIP1000000000000000000000', 'RBIQ1000000000000000000000', 0, '["x"]', false, 0.5, 900, now());
-- after down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM step WHERE item IS NOT NULL) THEN
    RAISE EXCEPTION 'an item is left for the older release to make stale';
  END IF;
  IF (SELECT text FROM answer_option WHERE id = 'RBIO1000000000000000000000' AND is_correct) IS DISTINCT FROM 'A' THEN
    RAISE EXCEPTION 'the older release does not find the question''s answer';
  END IF;
END $$;
-- The older release meanwhile: a question edited, a right answer logged without its credit.
-- (Before the step model, a question is edited in its own table.)
UPDATE step SET prompt = 'Which, edited?' WHERE id = 'RBIQ1000000000000000000000';
UPDATE question SET prompt = 'Which, edited?' WHERE id = 'RBIQ1000000000000000000000';
INSERT INTO answer_log (id, session_log_id, player_result_log_id, step_id, order_index, answer_value, is_correct, response_ms, received_at)
VALUES ('RBIA2000000000000000000000', 'RBIL1000000000000000000000', 'RBIP1000000000000000000000', 'RBIQ1000000000000000000000', 1, '"x"', true, 900, now());
-- after up again
DO $$
BEGIN
  IF (SELECT prompt FROM step WHERE id = 'RBIQ1000000000000000000000' AND item IS NULL) IS DISTINCT FROM 'Which, edited?' THEN
    RAISE EXCEPTION 'the edited question is not left for its item to be written again';
  END IF;
  IF (SELECT credit FROM answer_log WHERE id = 'RBIA1000000000000000000000') IS DISTINCT FROM 0.5 THEN
    RAISE EXCEPTION 'a partial credit was lost';
  END IF;
  IF (SELECT credit FROM answer_log WHERE id = 'RBIA2000000000000000000000') IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'a right answer of the older release has no credit';
  END IF;
END $$;
