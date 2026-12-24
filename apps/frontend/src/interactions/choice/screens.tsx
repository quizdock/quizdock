import { BarChart3, CheckCheck, CircleDot, LayoutGrid, SquareCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ImageChoiceGrid } from '../../game/image-choice';
import { answersArePictures, takesSeveral } from '../../game/interaction';
import { Distribution, OptionGrid, OptionTiles } from '../../game/live-components';
import { BACKDROP_EDGE } from '../../game/surface';
import { ChoiceAnswers, liveChoices, liveInteraction, Unsupported } from '../screen-parts';
import type { AnswerControlProps, InteractionScreens, RevealProps, SentAnswer } from '../screens';

/** Choices to pick: the tiles, in the projection's grid. */
function ChoiceControl({ question, draft, onPick, submit, remote, struckIds }: AnswerControlProps) {
  const { t } = useTranslation('live');
  const { choices } = question.interaction;
  if (!choices.length) return <Unsupported />;
  // In the room the text is read on the projection, at the same place in the same grid; a
  // remote participant has no projection, so it is in the tiles. Pictures alone are shown
  // in both cases: a phone has the room for them, and they are the answers.
  const Tiles = answersArePictures(question.interaction)
    ? ImageChoiceGrid
    : remote
      ? OptionGrid
      : OptionTiles;
  return (
    <>
      <Tiles options={choices} onPick={onPick} selectedIds={draft.selected} struckIds={struckIds} />
      {/* Several may be given: a tap ticks, the button sends. */}
      {takesSeveral(question.interaction) ? (
        <Button
          type="button"
          className={BACKDROP_EDGE}
          disabled={draft.selected.length === 0}
          onClick={() => submit(draft.selected)}
        >
          {t('player.submitAnswer')}
        </Button>
      ) : null}
    </>
  );
}

/** Each choice with its share of the answers. */
function ChoiceReveal({ question, reveal }: RevealProps) {
  return <Distribution options={question.interaction.choices} reveal={reveal} />;
}

/** On the room's screens the answers stay where they were, each with its count. */
function ChoiceRoomReveal({
  question,
  reveal,
  surface,
}: RevealProps & { surface: 'screen' | 'console' }) {
  const marks = {
    options: question.interaction.choices,
    correctIds: reveal.correct.map(String),
    counts: reveal.tally.counts ?? {},
  };
  if (answersArePictures(question.interaction)) {
    return surface === 'screen' ? (
      <ImageChoiceGrid fit="screen" className="flex-1" {...marks} />
    ) : (
      <ImageChoiceGrid className="max-w-xl" {...marks} />
    );
  }
  // The tiles filled in proportion to their answers, larger on the projection.
  return surface === 'screen' ? (
    <div className="w-full text-[1.2em]">
      <OptionGrid {...marks} answered={reveal.tally.answered} />
    </div>
  ) : (
    <OptionGrid {...marks} answered={reveal.tally.answered} />
  );
}

/** On the phone: what was asked and what this participant picked, next to the right answer. */
function ChoicePhoneReveal({
  question,
  reveal,
  yourAnswer,
}: RevealProps & { yourAnswer: SentAnswer | null }) {
  return (
    <OptionGrid
      options={question.interaction.choices}
      selectedIds={yourAnswer === null ? [] : [yourAnswer].flat().map(String)}
      // Nothing right to mark (a poll): no answer steps back.
      correctIds={question.interaction.graded ? reveal.correct.map(String) : undefined}
      layout="list"
    />
  );
}

/** Options to pick, one or several: a question with its right ones, or a poll. */
export const choice: InteractionScreens = {
  looks: {
    single_choice: { icon: CircleDot, hue: 262 },
    multiple_choice: { icon: SquareCheck, hue: 300 },
    true_false: { icon: CheckCheck, hue: 145 },
    poll: { icon: BarChart3, hue: 220 },
    image_choice: { icon: LayoutGrid, hue: 20 },
  },
  read: {
    marksWrong: true,
    live: (q, caps, url) => ({
      interaction: liveInteraction({
        kind: 'choice',
        ...(caps.severalRight ? { cardinality: 'multiple', maxChoices: 0 } : {}),
        choices: liveChoices(q, caps, url),
        graded: caps.graded,
      }),
      // Ungraded (a poll), no option is the right one.
      correct: caps.graded ? q.options.filter((o) => o.isCorrect).map((o) => o.id) : [],
    }),
  },
  Control: ChoiceControl,
  pinned: true,
  Answers: ChoiceAnswers,
  Reveal: ChoiceReveal,
  RoomReveal: ChoiceRoomReveal,
  PhoneReveal: ChoicePhoneReveal,
};
