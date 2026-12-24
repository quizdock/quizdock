import { textField } from '@quiz-dock/contracts';
import { Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { BACKDROP_EDGE } from '../../game/surface';
import { liveChoices, liveInteraction, Unsupported } from '../screen-parts';
import type {
  AnswerControlProps,
  AnswersProps,
  InteractionScreens,
  RevealProps,
  SentAnswer,
} from '../screens';
import { MatchedRows, MatchLists, MatchPicker, MatchResult, sidesOf } from './match-answer';
import { matchKey } from './match-key';

/** Two lists to pair: every item of the first one, then sent. */
function MatchControl({ question, draft, submit }: AnswerControlProps) {
  const { t } = useTranslation('live');
  const { interaction } = question;
  if (!interaction.choices.length) return <Unsupported />;
  return (
    <>
      <MatchPicker interaction={interaction} pairs={draft.selected} onChange={draft.setSelected} />
      <Button
        type="button"
        className={BACKDROP_EDGE}
        disabled={draft.selected.length < sidesOf(interaction)[0].length}
        onClick={() => submit(draft.selected)}
      >
        {t('player.submitAnswer')}
      </Button>
    </>
  );
}

function MatchAnswers({ question, surface }: AnswersProps) {
  return surface === 'screen' ? (
    <div className="flex w-full shrink-0 flex-col items-center text-[1.2em]">
      <MatchLists interaction={question.interaction} size={surface} />
    </div>
  ) : (
    <MatchLists interaction={question.interaction} size={surface} />
  );
}

/** Each item beside its own, with how many people paired them. */
function MatchReveal({ question, reveal, surface }: RevealProps & { surface?: string }) {
  return (
    <div
      className={cn('flex w-full flex-col items-center', surface === 'screen' && 'text-[1.2em]')}
    >
      <MatchedRows
        interaction={question.interaction}
        correct={reveal.correct}
        counts={reveal.tally.counts}
        answered={reveal.tally.answered}
      />
    </div>
  );
}

function MatchPhoneReveal({
  question,
  reveal,
  yourAnswer,
}: RevealProps & { yourAnswer: SentAnswer | null }) {
  return (
    <MatchResult
      interaction={question.interaction}
      correct={reveal.correct}
      yourPairs={yourAnswer === null ? null : [yourAnswer].flat().map(String)}
    />
  );
}

/** Two lists whose items go in pairs. */
export const match: InteractionScreens = {
  looks: { matching: { icon: Link2, hue: 185 } },
  read: {
    legend: 'questionForm.pairsLegend',
    after: (o) => ` → ${textField(o.fields, 'match') || '—'}`,
    live: (q, caps, url) => {
      const rights = q.options.map((o) => ({
        id: matchKey(o.id),
        text: textField(o.fields, 'match'),
        set: 1 as const,
      }));
      return {
        interaction: liveInteraction({
          kind: 'match',
          cardinality: 'multiple',
          baseType: 'directedPair',
          maxChoices: q.options.length,
          choices: [
            ...liveChoices(q, caps, url).map((c) => ({ ...c, set: 0 as const })),
            // Turned by one: no item stands beside its own. The game has its own order.
            ...rights.slice(1),
            ...rights.slice(0, 1),
          ],
        }),
        correct: q.options.map((o) => `${o.id} ${matchKey(o.id)}`),
      };
    },
  },
  Control: MatchControl,
  pinned: true,
  Answers: MatchAnswers,
  Reveal: MatchReveal,
  RoomReveal: MatchReveal,
  PhoneReveal: MatchPhoneReveal,
};
