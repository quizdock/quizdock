import type { QuestionRevealPayload, QuestionStartPayload } from '@quiz-dock/contracts';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatOr } from '@/lib/format';
import { cn } from '@/lib/utils';
import { editable } from './editable';
import { ImageChoiceGrid } from './image-choice';
import { answersArePictures, choiceLabel, takesSeveral } from './interaction';
import { ClosestList, Distribution, OptionGrid, OptionTiles } from './live-components';
import { MatchedRows, MatchLists, MatchPicker, MatchResult, sidesOf } from './match-answer';
import { SortableAnswer } from './sortable-answer';
import { BACKDROP_EDGE, BACKDROP_PANEL } from './surface';

/**
 * How an interaction plays on the live screens (SPECIFICATIONS-ANSWER-MODEL §8 ter), by
 * its QTI kind: what it shows while the question runs, the phone's control to answer with,
 * the answer revealed on each screen. A kind is said here once; the phone, the projection,
 * the console and the previews ask this, none tests a kind or a type's name. A new
 * interaction is one more entry.
 */

/** What a participant sent: a choice, several, an order, a word, a number. */
export type SentAnswer = string | string[] | number;

/**
 * What a participant is answering, kept by the phone's page: it outlives the control,
 * which leaves the screen once the answer is sent and comes back when it is refused.
 */
export interface AnswerDraft {
  /** The values given: the choices ticked, the pairs made. */
  selected: string[];
  setSelected: (next: string[]) => void;
  /** The choices' order as it stands; empty until it is known: the choices' own. */
  order: string[];
  setOrder: (next: string[]) => void;
  /** What is typed. */
  typed: string;
  setTyped: (next: string) => void;
}

export interface AnswerControlProps {
  question: QuestionStartPayload;
  draft: AnswerDraft;
  /** A choice tapped: sent at once, or ticked when several may be given. */
  onPick: (choiceId: string) => void;
  submit: (answer: SentAnswer) => void;
  /** At a distance: no projection to read the answers on. */
  remote: boolean;
  /** Struck by the 50:50 once it is out: grey and never picked. */
  struckIds?: string[];
}

export interface AnswersProps {
  question: QuestionStartPayload;
  /** `phone`: a preview of it, nothing to tap. */
  surface: 'screen' | 'console' | 'phone';
  /** Struck by the 50:50 once it is out. */
  struckIds?: string[];
  /** The right ones outlined, for the host alone (the console). */
  highlightIds?: string[];
}

export interface RevealProps {
  question: QuestionStartPayload;
  reveal: QuestionRevealPayload;
}

export interface InteractionLive {
  /** The phone's control to answer with. */
  Control: ComponentType<AnswerControlProps>;
  /**
   * Its control is tiles to tap, pinned to the bottom of the phone; one typed or ordered
   * stays in the flow (the keyboard would fight a pin).
   */
  pinned: boolean;
  /** What a screen shows of its answers while the question runs. */
  Answers: ComponentType<AnswersProps>;
  /** The answer revealed, where a screen has no drawing of its own for it. */
  Reveal: ComponentType<RevealProps>;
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

/** The choices as the room sees them, to pick or to put in order. */
function ChoiceAnswers({ question, surface, struckIds, highlightIds }: AnswersProps) {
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

/** Each choice with its share of the answers. */
function ChoiceReveal({ question, reveal }: RevealProps) {
  return <Distribution options={question.interaction.choices} reveal={reveal} />;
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
  const live = interactionLive(question.interaction.kind);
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

/** QuizDock's own, by the QTI interaction's name. */
const BUILT_IN: Record<'choice' | 'order' | 'match' | 'textEntry', InteractionLive> = {
  choice: {
    Control: ChoiceControl,
    pinned: true,
    Answers: ChoiceAnswers,
    Reveal: ChoiceReveal,
    RoomReveal: ChoiceRoomReveal,
    PhoneReveal: ChoicePhoneReveal,
  },
  order: {
    Control: OrderControl,
    pinned: false,
    Answers: ChoiceAnswers,
    Reveal: OrderReveal,
    // The order sent, by the choices' texts.
    said: (answer, question) =>
      Array.isArray(answer) ? inOrder(answer, question) : saidPlainly(answer),
  },
  match: {
    Control: MatchControl,
    pinned: true,
    Answers: MatchAnswers,
    Reveal: MatchReveal,
    RoomReveal: MatchReveal,
    PhoneReveal: MatchPhoneReveal,
  },
  textEntry: {
    Control: InputControl,
    pinned: false,
    Answers: InputAnswers,
    Reveal: ValueReveal,
  },
};

const registered = new Map<string, InteractionLive>(Object.entries(BUILT_IN));

/** Adds how an interaction plays; a kind already taken is refused. */
export function registerInteractionLive(kind: string, live: InteractionLive): void {
  if (registered.has(kind)) throw new Error(`interaction: "${kind}" is already registered`);
  registered.set(kind, live);
}

/** A kind the screens cannot draw: each says so, and the game goes on. */
const UNKNOWN: InteractionLive = {
  Control: Unsupported,
  pinned: false,
  Answers: Unsupported,
  Reveal: Unsupported,
  // What was sent could not be: nothing to say of it.
  said: () => null,
};

/** How an interaction plays, by its kind. */
export function interactionLive(kind: string): InteractionLive {
  return registered.get(kind) ?? UNKNOWN;
}

/** The phone's control for a question. */
export function AnswerControl(props: AnswerControlProps) {
  const { Control } = interactionLive(props.question.interaction.kind);
  return <Control {...props} />;
}

/** What a screen shows of the answers while the question runs. */
export function Answers(props: AnswersProps) {
  const live = interactionLive(props.question.interaction.kind);
  return <live.Answers {...props} />;
}

/** The answer revealed, plainly: where no screen has its own drawing of it. */
export function RevealAnswer(props: RevealProps) {
  const { Reveal } = interactionLive(props.question.interaction.kind);
  return <Reveal {...props} />;
}

/** The answer revealed on a screen of the room: the projection, the console. */
export function RoomReveal(props: RevealProps & { surface: 'screen' | 'console' }) {
  const live = interactionLive(props.question.interaction.kind);
  return live.RoomReveal ? <live.RoomReveal {...props} /> : <live.Reveal {...props} />;
}

/** The answer revealed on the phone, with what its participant answered. */
export function PhoneReveal(props: RevealProps & { yourAnswer: SentAnswer | null }) {
  const live = interactionLive(props.question.interaction.kind);
  return live.PhoneReveal ? <live.PhoneReveal {...props} /> : <SaidReveal {...props} />;
}
