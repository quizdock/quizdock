import type { Capabilities, LiveChoice, LiveInteraction } from '@quiz-dock/contracts';
import { useTranslation } from 'react-i18next';
import type { MediaResolver } from '@/lib/media-url';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { ImageChoiceGrid } from '../game/image-choice';
import { answersArePictures } from '../game/interaction';
import { OptionGrid, OptionTiles } from '../game/live-components';
import type { AnswersProps, InteractionReading, SentAnswer } from './screens';

/** What several interactions' screens are made of (SPECIFICATIONS-ANSWER-MODEL §8 septies). */

/** Nothing this screen can draw: it says so, and the game goes on. */
export function Unsupported() {
  const { t } = useTranslation('live');
  return <p className="text-muted-foreground">{t('player.unsupportedType')}</p>;
}

/** The choices as the room sees them, to pick or to put in order. */
export function ChoiceAnswers({ question, surface, struckIds, highlightIds }: AnswersProps) {
  const { choices } = question.interaction;
  const marks = { options: choices, struckIds };
  if (answersArePictures(question.interaction)) {
    if (surface === 'phone') return <ImageChoiceGrid options={choices} disabled />;
    // No picture of its own: the pictures are the answers, and take what is left.
    return surface === 'screen' ? (
      <ImageChoiceGrid fit="screen" className="min-h-[8em] flex-1" {...marks} />
    ) : (
      <ImageChoiceGrid highlightIds={highlightIds} className="max-w-xl" {...marks} />
    );
  }
  if (surface === 'phone') return <OptionTiles options={choices} disabled />;
  return surface === 'screen' ? (
    <div className="flex w-full shrink-0 flex-col items-center gap-[0.6em] text-[1.2em]">
      <OptionGrid {...marks} />
    </div>
  ) : (
    <OptionGrid highlightIds={highlightIds} {...marks} />
  );
}

/** What a participant answered, in words: one value; several have no wording of their own. */
export const saidPlainly = (answer: SentAnswer | null) =>
  answer !== null && !Array.isArray(answer) ? String(answer) : null;

/** The options as live choices; a picture still to choose is there, empty: its tile is drawn. */
export const liveChoices = (
  q: QuizDetailDtoQuestionsItem,
  caps: Capabilities,
  url: MediaResolver,
): LiveChoice[] =>
  q.options.map((o) => ({
    id: o.id,
    text: caps.mediaOptions ? '' : (o.text ?? ''),
    color: o.color as LiveChoice['color'],
    shape: o.shape as LiveChoice['shape'],
    ...(o.mediaId || caps.mediaOptions
      ? { picture: { src: o.mediaId ? url(o.mediaId) : '', alt: o.alt ?? '' } }
      : {}),
  }));

/** An interaction as a game's messages say it, for a preview: what it does not say is its simplest. */
export const liveInteraction = (
  over: Partial<LiveInteraction> & Pick<LiveInteraction, 'kind'>,
): LiveInteraction => ({
  responseId: 'RESPONSE',
  cardinality: 'single',
  baseType: 'identifier',
  maxChoices: 1,
  choices: [],
  graded: true,
  ...over,
});

/** A question nothing here can show. */
export const UNREADABLE: InteractionReading = {
  live: () => ({ interaction: liveInteraction({ kind: '', graded: false }), correct: [] }),
};
