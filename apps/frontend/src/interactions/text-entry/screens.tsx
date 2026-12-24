import { type Capabilities, normalizeAnswer } from '@quiz-dock/contracts';
import { Hash, TextCursorInput } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatOr } from '@/lib/format';
import { cn } from '@/lib/utils';
import { editable } from '../../game/editable';
import { ClosestList } from '../../game/live-components';
import { BACKDROP_PANEL } from '../../game/surface';
import { PropertyRow } from '../../routes/property-row';
import { liveInteraction, UNREADABLE } from '../screen-parts';
import type {
  AnswerControlProps,
  AnswerReadProps,
  AnswersProps,
  InteractionReading,
  InteractionScreens,
  RevealProps,
} from '../screens';

/** A typed answer: a number or a text, as its response is declared. */
function InputControl({ question, draft, submit }: AnswerControlProps) {
  const { t } = useTranslation('live');
  const numeric = question.interaction.baseType !== 'string';
  const valid = numeric
    ? draft.typed.trim() !== '' && Number.isFinite(Number(draft.typed))
    : draft.typed.trim() !== '';
  return (
    <form
      className={cn('flex w-full flex-col gap-3', BACKDROP_PANEL)}
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        submit(numeric ? Number(draft.typed) : draft.typed.trim());
      }}
    >
      {/* Shown once the answers open (the reading shows a message instead): the
          focus goes straight to it, the phone's keyboard with it. */}
      <Input
        autoFocus
        value={draft.typed}
        onChange={(e) => draft.setTyped(e.target.value)}
        type={numeric ? 'number' : 'text'}
        inputMode={numeric ? 'decimal' : 'text'}
        placeholder={numeric ? t('player.answerNumberPlaceholder') : t('player.answerPlaceholder')}
        className="text-center text-lg"
      />
      <Button type="submit" disabled={!valid}>
        {t('player.submitAnswer')}
      </Button>
    </form>
  );
}

/** A typed answer has nothing to show in the room: where it is given. */
function InputAnswers({ surface }: AnswersProps) {
  const { t } = useTranslation('live');
  if (surface === 'phone') {
    return <Input disabled placeholder={t('player.answerPlaceholder')} className="text-center" />;
  }
  return surface === 'screen' ? (
    <p {...editable('answer')} className="text-[1.8em] font-semibold">
      {t('screen.answerOnPhone')}
    </p>
  ) : (
    <p className="text-muted-foreground text-sm">{t('control.freeAnswer')}</p>
  );
}

/** The right value, or the accepted ones: a typed answer's reveal. */
function ValueReveal({ reveal }: RevealProps) {
  const { t } = useTranslation('live');
  return (
    <div className="qd-reveal flex w-full flex-col items-center gap-[0.75em]">
      <p className="text-[1.25em]">
        {t('reveal.goodAnswer')} <strong>{formatOr(reveal.correct.map(String))}</strong>
      </p>
      {reveal.closest ? <ClosestList rows={reveal.closest} /> : null}
    </div>
  );
}

/** The texts accepted. */
function TextSummary({ question: q }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  return (
    <PropertyRow label={t('questionForm.acceptedAnswersLegend')}>
      {q.acceptedAnswers.map((a) => a.text).join(' · ') || '—'}
    </PropertyRow>
  );
}

/** The number expected and its tolerance. */
function NumberSummary({ question: q }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  return (
    <PropertyRow label={t('questionForm.numericValueLabel')}>
      {q.numericValue ?? '—'}
      {q.numericTolerance && Number(q.numericTolerance) !== 0
        ? ` ${t('questionForm.numericToleranceShown', { value: q.numericTolerance })}`
        : ''}
    </PropertyRow>
  );
}

function NumberStage({ question }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  if (question.numericValue == null) return null;
  return (
    <div className="text-lg text-muted-foreground">
      {t('preview.numericTarget', {
        value: question.numericValue,
        tolerance: question.numericTolerance ?? 0,
      })}
    </div>
  );
}

/** A question read, by what is typed. */
const READ: Record<string, InteractionReading> = {
  string: {
    live: (q) => ({
      interaction: liveInteraction({ kind: 'textEntry', baseType: 'string' }),
      correct: q.acceptedAnswers.map((a) => a.normalized || normalizeAnswer(a.text)),
    }),
    Summary: TextSummary,
  },
  float: {
    live: (q) => ({
      interaction: liveInteraction({ kind: 'textEntry', baseType: 'float' }),
      correct: q.numericValue != null ? [Number(q.numericValue)] : [],
    }),
    Summary: NumberSummary,
    Stage: NumberStage,
  },
};
const readOf = (caps: Capabilities) => READ[caps.baseType ?? ''] ?? UNREADABLE;

/** A typed answer: a text among those accepted, or a number. */
export const textEntry: InteractionScreens = {
  looks: {
    text_input: { icon: TextCursorInput, hue: 50 },
    numeric: { icon: Hash, hue: 95 },
  },
  read: {
    live: (q, caps, url) => readOf(caps).live(q, caps, url),
    Summary: (props) => {
      const { Summary } = readOf(props.caps);
      return Summary ? <Summary {...props} /> : null;
    },
    Stage: (props) => {
      const { Stage } = readOf(props.caps);
      return Stage ? <Stage {...props} /> : null;
    },
  },
  Control: InputControl,
  pinned: false,
  Answers: InputAnswers,
  Reveal: ValueReveal,
};
