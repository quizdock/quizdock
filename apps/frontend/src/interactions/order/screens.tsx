import type { QuestionStartPayload } from '@quiz-dock/contracts';
import { ArrowDownWideNarrow } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { choiceLabel } from '../../game/interaction';
import { SortableAnswer } from '../../game/sortable-answer';
import { BACKDROP_PANEL } from '../../game/surface';
import {
  ChoiceAnswers,
  liveChoices,
  liveInteraction,
  saidPlainly,
  Unsupported,
} from '../screen-parts';
import type { AnswerControlProps, InteractionScreens, RevealProps } from '../screens';

/** An order to put right: a list to reorder, then sent. */
function OrderControl({ question, draft, submit }: AnswerControlProps) {
  const { t } = useTranslation('live');
  const { choices } = question.interaction;
  if (!choices.length) return <Unsupported />;
  const ordered = draft.order.length ? draft.order : choices.map((c) => c.id);
  return (
    <div className={cn('flex w-full flex-col gap-[0.75em]', BACKDROP_PANEL)}>
      <SortableAnswer options={choices} order={ordered} onChange={draft.setOrder} />
      <Button type="button" onClick={() => submit(ordered)}>
        {t('player.submitAnswer')}
      </Button>
    </div>
  );
}

/** Choices named one after the other, by their texts. */
const inOrder = (ids: readonly unknown[], question: QuestionStartPayload): string =>
  ids
    .map((id) => {
      const choice = question.interaction.choices.find((c) => c.id === id);
      return choice ? choiceLabel(choice) : String(id);
    })
    .join(' → ');

function OrderReveal({ question, reveal }: RevealProps) {
  const { t } = useTranslation('live');
  return (
    <p className="text-[1.25em]">
      {t('reveal.goodOrder')} <strong>{inOrder(reveal.correct, question)}</strong>
    </p>
  );
}

/** Options to put in their right order. */
export const order: InteractionScreens = {
  looks: { ordering: { icon: ArrowDownWideNarrow, hue: 345 } },
  read: {
    ranked: true,
    live: (q, caps, url) => ({
      interaction: liveInteraction({
        kind: 'order',
        cardinality: 'ordered',
        maxChoices: q.options.length,
        choices: liveChoices(q, caps, url),
      }),
      correct: [...q.options]
        .sort((a, b) => (a.correctOrderIndex ?? 0) - (b.correctOrderIndex ?? 0))
        .map((o) => o.id),
    }),
  },
  Control: OrderControl,
  pinned: false,
  Answers: ChoiceAnswers,
  Reveal: OrderReveal,
  // The order sent, by the choices' texts.
  said: (answer, question) =>
    Array.isArray(answer) ? inOrder(answer, question) : saidPlainly(answer),
};
