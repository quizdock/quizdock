import type {
  Capabilities,
  QuestionRevealPayload,
  QuestionStartPayload,
} from '@quiz-dock/contracts';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatOr } from '@/lib/format';
import { cn } from '@/lib/utils';
import { capsOf } from '@/steps/step-caps';
import { answerPicture } from './media/media-frame';
import { ProjectedChoice } from './projected-choice';
import { ImageChoiceGrid } from './image-choice';
import { ClosestList, Distribution, OptionGrid, OptionTiles } from './live-components';
import { SortableAnswer } from './sortable-answer';
import { BACKDROP_EDGE, BACKDROP_PANEL } from './surface';

/**
 * How an answer mode plays on the live screens (SPECIFICATIONS-STEP-MODEL §3): the
 * phone's control to answer with, the answer revealed on each screen. A mode is said
 * here once; the phone, the projection and the console ask this, none tests a type's
 * name. A new mode is one more entry.
 */

/** What a participant sent: an option, several, an order, a word, a number. */
export type SentAnswer = string | string[] | number;

/**
 * What a participant is answering, kept by the phone's page: it outlives the control,
 * which leaves the screen once the answer is sent and comes back when it is refused.
 */
export interface AnswerDraft {
  /** The options ticked. */
  selected: string[];
  /** The options' order as it stands; empty until it is known: the options' own. */
  order: string[];
  setOrder: (next: string[]) => void;
  /** What is typed. */
  typed: string;
  setTyped: (next: string) => void;
}

export interface AnswerControlProps {
  question: QuestionStartPayload;
  caps: Capabilities;
  draft: AnswerDraft;
  /** An option tapped: sent at once, or ticked when several may be right. */
  onPick: (optionId: string) => void;
  submit: (answer: SentAnswer) => void;
  /** At a distance: no projection to read the answers on. */
  remote: boolean;
  /** Struck by the 50:50 once it is out: grey and never picked. */
  struckIds?: string[];
}

export interface RevealProps {
  question: QuestionStartPayload;
  reveal: QuestionRevealPayload;
}

export interface AnswerModeLive {
  /** The phone's control to answer with. */
  Control: ComponentType<AnswerControlProps>;
  /**
   * Its control is tiles to tap, pinned to the bottom of the phone; one typed or ordered
   * stays in the flow (the keyboard would fight a pin).
   */
  pinned: boolean;
  /** The answer revealed, where a screen has no drawing of its own for it. */
  Reveal: ComponentType<RevealProps>;
  /** Leave space for a chart above the projected text answers. */
  projectedChart?: boolean;
  /** Its own reveal on the room's screens, the projection and the console. */
  RoomReveal?: ComponentType<RevealProps & { surface: 'screen' | 'console' }>;
  /** Its own reveal on the phone, the participant's answer in it. */
  PhoneReveal?: ComponentType<RevealProps & { yourAnswer: SentAnswer | null }>;
  /** The participant's answer in words, said beside the reveal; null: nothing to say. */
  said?: (answer: SentAnswer | null, question: QuestionStartPayload) => string | null;
}

function Unsupported() {
  const { t } = useTranslation('live');
  return <p className="text-muted-foreground">{t('player.unsupportedType')}</p>;
}

/** A typed answer: a number or a text. */
function InputControl({ caps, draft, submit }: AnswerControlProps) {
  const { t } = useTranslation('live');
  const numeric = caps.inputType === 'number';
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

/** An order to put right: a list to reorder, then sent. */
function OrderControl({ question, draft, submit }: AnswerControlProps) {
  const { t } = useTranslation('live');
  const opts = question.options ?? [];
  if (!opts.length) return <Unsupported />;
  const ordered = draft.order.length ? draft.order : opts.map((o) => o.id);
  return (
    <div className={cn('flex w-full flex-col gap-[0.75em]', BACKDROP_PANEL)}>
      <SortableAnswer options={opts} order={ordered} onChange={draft.setOrder} />
      <Button type="button" onClick={() => submit(ordered)}>
        {t('player.submitAnswer')}
      </Button>
    </div>
  );
}

/** Options to pick: the tiles, in the projection's grid. */
function PickControl({
  question,
  caps,
  draft,
  onPick,
  submit,
  remote,
  struckIds,
}: AnswerControlProps) {
  const { t } = useTranslation('live');
  const opts = question.options ?? [];
  if (!opts.length) return <Unsupported />;
  return (
    <>
      {/* In the room the text is read on the projection, at the same place in the
          same grid; a remote participant has no projection, so it is in the tiles. */}
      {caps.mediaOptions ? (
        // The pictures themselves, in the projection's order, in the room as at a
        // distance: a phone has the room for them, and they are the answers.
        <ImageChoiceGrid
          options={opts}
          onPick={onPick}
          selectedIds={draft.selected}
          struckIds={struckIds}
        />
      ) : remote ? (
        <OptionGrid
          options={opts}
          onPick={onPick}
          selectedIds={draft.selected}
          struckIds={struckIds}
        />
      ) : (
        <OptionTiles
          options={opts}
          onPick={onPick}
          selectedIds={draft.selected}
          struckIds={struckIds}
        />
      )}
      {/* Several may be right: a tap ticks, the button sends. */}
      {caps.severalRight ? (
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

/** The right value, or the accepted ones: a typed answer's reveal, and the one of last resort. */
function ValueReveal({ reveal }: RevealProps) {
  const { t } = useTranslation('live');
  const val = reveal.correctValue;
  const text = Array.isArray(val) ? formatOr(val.map(String)) : (val ?? '');
  return (
    <div className="qd-reveal flex w-full flex-col items-center gap-[0.75em]">
      <p className="text-[1.25em]">
        {t('reveal.goodAnswer')} <strong>{String(text)}</strong>
      </p>
      {reveal.closest ? <ClosestList rows={reveal.closest} /> : null}
    </div>
  );
}

/** Each option with its share of the answers. */
function PickReveal(props: RevealProps) {
  const opts = props.question.options;
  return opts?.length ? (
    <Distribution options={opts} reveal={props.reveal} />
  ) : (
    <ValueReveal {...props} />
  );
}

/** The right order: the right value is a list of ids, said by their texts. */
function OrderReveal(props: RevealProps) {
  const { t } = useTranslation('live');
  const opts = props.question.options;
  if (!opts?.length) return <ValueReveal {...props} />;
  const ids = Array.isArray(props.reveal.correctValue) ? props.reveal.correctValue : [];
  const labels = ids.map((id) => opts.find((o) => o.id === id)?.text ?? id);
  return (
    <p className="text-[1.25em]">
      {t('reveal.goodOrder')} <strong>{labels.join(' → ')}</strong>
    </p>
  );
}

/** On the room's screens the answers stay where they were, each with its count. */
function PickRoomReveal({
  question,
  reveal,
  surface,
}: RevealProps & { surface: 'screen' | 'console' }) {
  const correct = reveal.correctOptionIds ?? [];
  if (capsOf(question).mediaOptions) {
    return surface === 'screen' ? (
      <ImageChoiceGrid
        fit="screen"
        className="flex-1"
        options={question.options ?? []}
        correctIds={correct}
        counts={reveal.distribution}
      />
    ) : (
      <ImageChoiceGrid
        options={question.options ?? []}
        correctIds={correct}
        counts={reveal.distribution}
        className="max-w-xl"
      />
    );
  }
  if (!question.options?.length) return <PickReveal question={question} reveal={reveal} />;
  if (surface === 'screen' && !answerPicture(question)) {
    return <ProjectedChoice options={question.options} reveal={reveal} />;
  }
  const grid = (
    <OptionGrid options={question.options} correctIds={correct} counts={reveal.distribution} />
  );
  // The tiles filled in proportion to their answers, larger on the projection.
  return surface === 'screen' ? <div className="w-full text-[1.2em]">{grid}</div> : grid;
}

/** What a participant answered, in words: one value; several have no wording of their own. */
const saidPlainly = (answer: SentAnswer | null) =>
  answer !== null && !Array.isArray(answer) ? String(answer) : null;

/** The reveal on the phone, under what its participant answered. */
function SaidReveal({
  question,
  reveal,
  yourAnswer,
}: RevealProps & { yourAnswer: SentAnswer | null }) {
  const { t } = useTranslation('live');
  const live = answerModeLive(capsOf(question).answerMode);
  const said = (live.said ?? saidPlainly)(yourAnswer, question);
  return (
    <div className="flex w-full flex-col items-center gap-[0.5em]">
      {said !== null ? (
        <p className="text-muted-foreground text-[0.95em]">
          {t('reveal.yourAnswer')} <strong>{said}</strong>
        </p>
      ) : null}
      <live.Reveal question={question} reveal={reveal} />
    </div>
  );
}

/** On the phone: what was asked and what this participant picked, next to the right answer. */
function PickPhoneReveal(props: RevealProps & { yourAnswer: SentAnswer | null }) {
  const { question, reveal, yourAnswer } = props;
  if (!question.options?.length) return <SaidReveal {...props} />;
  return (
    <OptionGrid
      options={question.options}
      selectedIds={yourAnswer === null ? [] : [yourAnswer].flat().map(String)}
      correctIds={reveal.correctOptionIds}
      layout="list"
    />
  );
}

const BUILT_IN: Record<'pick' | 'order' | 'input', AnswerModeLive> = {
  pick: {
    Control: PickControl,
    pinned: true,
    Reveal: PickReveal,
    projectedChart: true,
    RoomReveal: PickRoomReveal,
    PhoneReveal: PickPhoneReveal,
  },
  order: {
    Control: OrderControl,
    pinned: false,
    Reveal: OrderReveal,
    // The order sent, by the options' texts.
    said: (answer, question) =>
      Array.isArray(answer)
        ? answer.map((id) => question.options?.find((o) => o.id === id)?.text ?? id).join(' → ')
        : saidPlainly(answer),
  },
  input: {
    Control: InputControl,
    pinned: false,
    Reveal: ValueReveal,
  },
};

const registered = new Map<string, AnswerModeLive>(Object.entries(BUILT_IN));

/** Adds how a mode plays; a name already taken is refused. */
export function registerAnswerModeLive(mode: string, live: AnswerModeLive): void {
  if (registered.has(mode)) throw new Error(`answer mode: "${mode}" is already registered`);
  registered.set(mode, live);
}

/**
 * A mode the screens were not told of (a type from elsewhere): its options are still
 * tiles to tap when it has some, its right value is still said.
 */
const UNKNOWN: AnswerModeLive = { Control: PickControl, pinned: false, Reveal: ValueReveal };

/** How a mode plays, by its name. */
export function answerModeLive(mode: string | null): AnswerModeLive {
  return (mode && registered.get(mode)) || UNKNOWN;
}

/** The phone's control for a question. */
export function AnswerControl(props: Omit<AnswerControlProps, 'caps'>) {
  const caps = capsOf(props.question);
  const { Control } = answerModeLive(caps.answerMode);
  return <Control {...props} caps={caps} />;
}

/** The answer revealed, plainly: where no screen has its own drawing of it. */
export function RevealAnswer(props: RevealProps) {
  const { Reveal } = answerModeLive(capsOf(props.question).answerMode);
  return <Reveal {...props} />;
}

/** The answer revealed on a screen of the room: the projection, the console. */
export function RoomReveal(props: RevealProps & { surface: 'screen' | 'console' }) {
  const live = answerModeLive(capsOf(props.question).answerMode);
  return live.RoomReveal ? <live.RoomReveal {...props} /> : <live.Reveal {...props} />;
}

/** The answer revealed on the phone, with what its participant answered. */
export function PhoneReveal(props: RevealProps & { yourAnswer: SentAnswer | null }) {
  const live = answerModeLive(capsOf(props.question).answerMode);
  return live.PhoneReveal ? <live.PhoneReveal {...props} /> : <SaidReveal {...props} />;
}
