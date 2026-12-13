import {
  type QuestionFifty,
  type QuestionIssue,
  type QuestionTypeName,
  questionIssues,
} from '@quiz-dock/contracts';
import { validationText } from '../api/error-text';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';

/** What a saved question still misses to be played: the server's own check. */
export function savedQuestionIssues(q: QuizDetailDtoQuestionsItem): QuestionIssue[] {
  return questionIssues({
    type: q.type as QuestionTypeName,
    prompt: q.prompt,
    media: q.media as { visual?: unknown; audio?: unknown } | null,
    multiSelect: q.multiSelect,
    numericValue: q.numericValue == null ? null : Number(q.numericValue),
    numericTolerance: q.numericTolerance == null ? null : Number(q.numericTolerance),
    options: q.options,
    acceptedAnswers: q.acceptedAnswers,
    fifty: q.fifty as QuestionFifty | null | undefined,
  });
}

/** A message shown under a field: an error blocks the save, a warning does not. */
export interface FieldIssue {
  /** Dotted path of the field (`options.1.alt`). */
  field: string;
  text: string;
  tone: 'error' | 'warning';
}

/** Completeness issues as warnings: a draft saves them, publishing waits for them. */
export const issuesAsWarnings = (issues: QuestionIssue[]): FieldIssue[] =>
  issues.map((i) => ({ field: i.path.join('.'), text: validationText(i.code), tone: 'warning' }));

/** Structure issues (a Zod parse, a refused save) as errors, by field. */
export const issuesAsErrors = (
  issues: { path: PropertyKey[]; code: string; message?: string }[],
): FieldIssue[] =>
  issues.map((i) => ({
    field: i.path.map(String).join('.') || '_',
    // A business rule carries its domain code as its message.
    text: validationText(i.code === 'custom' && i.message ? i.message : i.code),
    tone: 'error',
  }));

/** The issues about `field` or anything under it (`options` → `options.1.alt`). */
export const issuesFor = (issues: FieldIssue[], field: string): FieldIssue[] =>
  issues.filter((i) => i.field === field || i.field.startsWith(`${field}.`));

/** Dispatched on a field about to be shown: a hidden tab holding it opens. */
export const REVEAL_EVENT = 'step-reveal';

/**
 * Brings an element of the form into sight: every fold it is buried in opens (a
 * `<details>`, however deep), then it scrolls to the middle of the screen.
 */
export function revealInForm(el: Element) {
  // Said to whatever holds it hidden (the step's tabs): it shows it first.
  el.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }));
  for (
    let fold = el.closest('details');
    fold;
    fold = fold.parentElement?.closest('details') ?? null
  ) {
    fold.open = true;
  }
  el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

/** Scrolls to a field the author must see (`options.1.alt` → the options) and focuses it. */
export function focusField(field: string, within?: string) {
  const section = document.getElementById(`qf-${field.split('.')[0]}`);
  // One part of the field (an answer's row): its text first, its buttons after.
  const part = within ? section?.querySelector<HTMLElement>(within) : null;
  const box = part ?? section;
  if (!box) return;
  const control =
    (part &&
      part.querySelector<HTMLElement>('[contenteditable="true"], input, textarea, select')) ||
    box.querySelector<HTMLElement>('input, select, textarea, [contenteditable="true"], button');
  // Every fold it is buried in opens, those around the field and those inside it (a
  // background's own fold): the control must be seen before it takes the focus.
  revealInForm(control ?? box);
  control?.focus({ preventScroll: true });
}
