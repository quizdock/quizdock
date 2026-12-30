import { baseLanguage, canonicalLanguage, oneLanguage } from '@quiz-dock/contracts';
import { contentLang } from '../i18n/content-language';

/**
 * Whether a quiz reads as written in the language it says (SPECIFICATIONS-SHARED-PLAY §6).
 * Guessed on this device, by franc-min (MIT, 55 kB, loaded when first asked), and silent when
 * unsure: a short quiz, or one full of names, gives nothing to go by. Tuned on the sample
 * quizzes in sixteen languages: no false alarm, no language named wrongly.
 */
export type LanguageCheck =
  | { state: 'same' }
  /** Another language, named (BCP 47). */
  | { state: 'other'; language: string }
  /** Not the one said, without knowing which. */
  | { state: 'wrong' }
  /** Nothing can be said. */
  | { state: 'unsure' };

/** Letters under which a text says nothing (about three questions). */
const MIN_LETTERS = 120;
/** Letters judged at once: a longer text votes piece by piece, its scores being too close. */
const PIECE = 200;
/** How far ahead of the next one a piece's language must be to count. */
const MARGIN = 0.05;
/** The share of the pieces a language needs to be named. */
const SHARE = 0.5;
/** A chosen language scoring this close to the first is not contradicted. */
const NEAR = 0.9;

/** The languages franc-min knows: of another, it can only name a neighbour. */
const KNOWN = new Set(
  (
    'spa eng por ind fra deu jav vie ita tur pol swh sun ron hau fuv bos hrv nld srp ckb yor uzn zlm ibo ' +
    'ceb tgl hun azj ces run plt qug mad nya zyb kin zul swe lin som hms hnj ilo rus ukr koi bel bul kaz ' +
    'arb urd pes skr pbu hin mar mai bho npi mag cmn jpn kor ben tel tam guj kan mal mya pan amh tha sin ell'
  )
    .split(' ')
    .map(canonical),
);

/** `fra` → `fr`, `cmn` → `zh`: as a quiz says its language. */
function canonical(code: string): string {
  return canonicalLanguage(code) ?? code;
}

const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** Its letters, one of a dense script counting for three. */
const weigh = (text: string) => (text.match(/\p{L}/gu)?.length ?? 0) * (DENSE.test(text) ? 3 : 1);

/** The text in pieces of about `PIECE` letters, cut between its lines. */
function piecesOf(text: string): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const line of text.split('\n')) {
    piece += `${piece && '\n'}${line}`;
    if (weigh(piece) >= PIECE) {
      pieces.push(piece);
      piece = '';
    }
  }
  if (weigh(piece) >= PIECE / 2 || pieces.length === 0) pieces.push(piece);
  return pieces;
}

export async function checkLanguage(text: string, chosen: string): Promise<LanguageCheck> {
  // In several languages, or not said: there is nothing to compare with.
  if (!oneLanguage(chosen)) return { state: 'same' };
  const wanted = canonical(baseLanguage(chosen));
  if (weigh(text) < MIN_LETTERS || !KNOWN.has(wanted)) return { state: 'unsure' };
  const { francAll } = await import('franc-min');
  const pieces = piecesOf(text);
  const votes = new Map<string, number>();
  let own = 0;
  for (const piece of pieces) {
    const scores = francAll(piece).map(([code, score]) => [canonical(code), score] as const);
    const [first, second] = scores;
    // A writing it does not know (Hebrew, Georgian): it votes for nothing.
    if (first[0] === 'und') continue;
    own = Math.max(own, scores.find(([code]) => code === wanted)?.[1] ?? 0);
    if (first[0] === wanted || first[1] - (second?.[1] ?? 0) >= MARGIN)
      votes.set(first[0], (votes.get(first[0]) ?? 0) + 1);
  }
  const [top, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (top === wanted) return { state: 'same' };
  // Some of it reads as said; or Japanese written in kanji alone, which reads as Chinese.
  if (votes.has(wanted) || (wanted === 'ja' && top === 'zh')) return { state: 'unsure' };
  if (top && count / pieces.length >= SHARE)
    // The app's own tag when it speaks it; a language's variants are not told apart.
    return { state: 'other', language: contentLang(top) ?? top };
  return own >= NEAR ? { state: 'unsure' } : { state: 'wrong' };
}

/** What a quiz says in words, one text a line: Markdown's marks, links and `{variables}` left out. */
export function wordsOf(quiz: {
  questions: {
    prompt: string;
    answerExplanation?: string | null;
    options?: { text?: string | null }[];
    hint?: unknown;
  }[];
  slides: { blocks: unknown }[];
}): string {
  const texts: string[] = [];
  const read = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(read);
    else if (value && typeof value === 'object')
      for (const [key, held] of Object.entries(value)) {
        if ((key === 'text' || key === 'md') && typeof held === 'string') texts.push(held);
        else if (typeof held === 'object') read(held);
      }
  };
  for (const slide of quiz.slides) read(slide.blocks);
  for (const q of quiz.questions) {
    texts.push(q.prompt, q.answerExplanation ?? '');
    for (const o of q.options ?? []) texts.push(o.text ?? '');
    read(q.hint);
  }
  return texts
    .map((text) =>
      text
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\{\w+\}|https?:\/\/\S+|[*_`#>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n');
}
