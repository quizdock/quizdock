import { Prisma } from '@prisma/client';

/**
 * Anything shaped like a media id (a ULID) in a text: a Markdown image's URL, a
 * slide's image block, a frozen snapshot. Matches that are quiz or question ids
 * fall away when joined to `media_asset`.
 */
const MEDIA_ID = '([0-9A-HJKMNP-TV-Z]{26})';

/**
 * Where a media can be used, said once for every reader: the author's library,
 * the credits, the administration, a deletion and the clean-up. A new place is
 * added here, to both forms, and to `media-usage.spec.ts`.
 */

/** The relations through which a quiz, or a theme, holds a media in a slot (its foreign keys). */
export const MEDIA_SLOTS = [
  'coverForQuizzes',
  'coverForSelections',
  // A step's background, and its elements' media: a picture, a video, a sound, a hint's
  // (SPECIFICATIONS-STEP-MODEL §7). The frozen question and slide rows hold none.
  'stepBackgrounds',
  'elementVisuals',
  'elementAudios',
  'options',
  // A quiz theme's icons, font, sounds and picture (docs/themes.md).
  'themes',
] as const satisfies readonly (keyof Prisma.MediaAssetCountOutputTypeSelect)[];

/**
 * Every (quiz, media) use, in one pass over the quizzes: the slots, the
 * options, the slides, and the ids found in their texts. Read once for a whole
 * page, where a `LIKE` per media would scan every text again for each (the
 * library of an author with 2,000 quizzes and 200 media: 28 s, against 0.2 s).
 */
export const QUIZ_MEDIA_REFS = Prisma.sql`
  SELECT q.id AS quiz_id, q.cover_media_id AS media_id FROM quiz q WHERE q.cover_media_id IS NOT NULL
  UNION ALL
  SELECT x.quiz_id, x.background_media_id FROM step x WHERE x.background_media_id IS NOT NULL
  UNION ALL
  SELECT x.quiz_id, v.media_id FROM step_element e JOIN step x ON x.id = e.step_id
    CROSS JOIN LATERAL (VALUES (e.visual_media_id), (e.audio_media_id)) v (media_id)
    WHERE v.media_id IS NOT NULL
  UNION ALL
  SELECT x.quiz_id, o.media_id FROM answer_option o JOIN step x ON x.id = o.step_id
    WHERE o.media_id IS NOT NULL
  UNION ALL
  SELECT q.id, r[1] FROM quiz q, regexp_matches(COALESCE(q.description, ''), ${MEDIA_ID}, 'g') r
  UNION ALL
  -- A question's words, a slide's blocks, an element's words (an explanation, a hint).
  SELECT x.quiz_id, r[1] FROM step x,
    regexp_matches(x.prompt || ' ' || COALESCE(x.blocks::text, ''), ${MEDIA_ID}, 'g') r
  UNION ALL
  SELECT x.quiz_id, r[1] FROM step_element e JOIN step x ON x.id = e.step_id,
    regexp_matches(e.data::text, ${MEDIA_ID}, 'g') r
  UNION ALL
  SELECT x.quiz_id, r[1] FROM answer_option o JOIN step x ON x.id = o.step_id,
    regexp_matches(COALESCE(o.text, ''), ${MEDIA_ID}, 'g') r`;

/** Every (archived session, media) its frozen snapshot shows, in one pass. */
export const ARCHIVED_MEDIA_REFS = Prisma.sql`
  SELECT g.id AS session_id, r[1] AS media_id
  FROM game_session_log g, regexp_matches(g.quiz_snapshot::text, ${MEDIA_ID}, 'g') r`;

/**
 * Whether a text still shows the media `id`: the text places of the two forms
 * above, for a single media once its slots are known to be empty. A `LIKE` per
 * table: ten times faster than reading every id out of every text.
 */
export function shownInText(id: string): Prisma.Sql {
  const pattern = `%${id}%`;
  return Prisma.sql`(
    EXISTS (SELECT 1 FROM quiz WHERE description LIKE ${pattern})
    OR EXISTS (SELECT 1 FROM step WHERE prompt LIKE ${pattern} OR blocks::text LIKE ${pattern})
    OR EXISTS (SELECT 1 FROM step_element WHERE data::text LIKE ${pattern})
    OR EXISTS (SELECT 1 FROM answer_option WHERE text LIKE ${pattern})
    OR EXISTS (SELECT 1 FROM game_session_log WHERE quiz_snapshot::text LIKE ${pattern})
  )`;
}
