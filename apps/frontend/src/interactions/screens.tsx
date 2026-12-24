import type {
  Capabilities,
  FieldValues,
  LiveInteraction,
  LiveValue,
  QuestionRevealPayload,
  QuestionStartPayload,
} from '@quiz-dock/contracts';
import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { MediaResolver } from '@/lib/media-url';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { choice } from './choice/screens';
import { match } from './match/screens';
import { order } from './order/screens';
import { saidPlainly, UNREADABLE, Unsupported } from './screen-parts';
import { textEntry } from './text-entry/screens';

/**
 * How an interaction shows on the screens (SPECIFICATIONS-ANSWER-MODEL §8 septies): while the
 * question runs, on the phone that answers it, once it is revealed, and out of a game, where a
 * saved question is read. Each has its folder here; the phone, the projection, the console and
 * the previews ask this, none knows an interaction's name. The phone loads these files: none
 * may import the editor's (`editor.ts`), which are another entry.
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

/** How a question is answered and what is right, as a game's messages carry them. */
export interface AnswerLive {
  interaction: LiveInteraction;
  correct: LiveValue[];
}

/** A question read, with what its type offers. */
export interface AnswerReadProps {
  question: QuizDetailDtoQuestionsItem;
  caps: Capabilities;
}

/** How a saved question is shown out of a game: in a list, in its properties, in a preview. */
export interface InteractionReading {
  /** Its options have a right order: a list shows them in it, each with its rank. */
  ranked?: boolean;
  /** Its right options stand among the others: a list dims the wrong ones. */
  marksWrong?: boolean;
  /** What its options are called over a list, by the key of its words: answers when not said. */
  legend?: string;
  /** What a list says of an option after its text: the other side of a pair. */
  after?: (o: { fields?: FieldValues }) => string;
  /** What the server reads from the question's item, for the preview (its options by their ids). */
  live: (q: QuizDetailDtoQuestionsItem, caps: Capabilities, url: MediaResolver) => AnswerLive;
  /** Its own rows in the question's properties, the options' list apart. */
  Summary?: ComponentType<AnswerReadProps>;
  /** Its own line on the stage's preview, under the options. */
  Stage?: ComponentType<AnswerReadProps>;
}

/** What shows a type of question at a glance: its icon, and the hue of its colour (`index.css`). */
export interface TypeLook {
  icon: LucideIcon;
  hue: number;
}

/** All that the screens know of an interaction, the editor's form apart. */
export interface InteractionScreens {
  /** How its types look, by their names. */
  looks: Record<string, TypeLook>;
  /** A question of it, out of a game. */
  read: InteractionReading;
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

const registered = new Map<string, InteractionScreens>();

/** Adds an interaction's screens; one already taken is refused. */
export function registerInteractionScreens(name: string, screens: InteractionScreens): void {
  if (registered.has(name)) throw new Error(`interaction: "${name}" is already registered`);
  registered.set(name, screens);
}

Object.entries({ choice, order, match, textEntry }).forEach(([name, screens]) =>
  registerInteractionScreens(name, screens),
);

/** An interaction the screens cannot draw: each says so, and the game goes on. */
const UNKNOWN: InteractionScreens = {
  looks: {},
  read: UNREADABLE,
  Control: Unsupported,
  pinned: false,
  Answers: Unsupported,
  Reveal: Unsupported,
  // What was sent could not be: nothing to say of it.
  said: () => null,
};

/** An interaction's screens, by its name. */
export function interactionScreens(name: string | null): InteractionScreens {
  return (name && registered.get(name)) || UNKNOWN;
}

/** The reveal on the phone, under what its participant answered. */
function SaidReveal({
  question,
  reveal,
  yourAnswer,
}: RevealProps & { yourAnswer: SentAnswer | null }) {
  const { t } = useTranslation('live');
  const live = interactionScreens(question.interaction.kind);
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

/** The phone's control for a question. */
export function AnswerControl(props: AnswerControlProps) {
  const { Control } = interactionScreens(props.question.interaction.kind);
  return <Control {...props} />;
}

/** What a screen shows of the answers while the question runs. */
export function Answers(props: AnswersProps) {
  const live = interactionScreens(props.question.interaction.kind);
  return <live.Answers {...props} />;
}

/** The answer revealed, plainly: where no screen has its own drawing of it. */
export function RevealAnswer(props: RevealProps) {
  const { Reveal } = interactionScreens(props.question.interaction.kind);
  return <Reveal {...props} />;
}

/** The answer revealed on a screen of the room: the projection, the console. */
export function RoomReveal(props: RevealProps & { surface: 'screen' | 'console' }) {
  const live = interactionScreens(props.question.interaction.kind);
  return live.RoomReveal ? <live.RoomReveal {...props} /> : <live.Reveal {...props} />;
}

/** The answer revealed on the phone, with what its participant answered. */
export function PhoneReveal(props: RevealProps & { yourAnswer: SentAnswer | null }) {
  const live = interactionScreens(props.question.interaction.kind);
  return live.PhoneReveal ? <live.PhoneReveal {...props} /> : <SaidReveal {...props} />;
}
