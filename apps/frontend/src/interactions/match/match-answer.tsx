import type { LiveChoice, LiveInteraction, LiveValue } from '@quiz-dock/contracts';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Markdown } from '@/components/markdown';
import { ShapeIcon } from '@/components/shape-icon';
import { COLOR_BG, COLOR_FG, COLOR_TEXT, OPTION_BG_FALLBACK } from '@/lib/option-style';
import { cn } from '@/lib/utils';
import { editable } from '../../game/editable';
import { choiceLabel } from '../../game/interaction';
import { BACKDROP_EDGE, BACKDROP_PANEL, PICKED_RING } from '../../game/surface';

/**
 * Two lists whose items go in pairs, on the live screens (SPECIFICATIONS-ANSWER-MODEL §8
 * quinquies). The first list has the answers' colours and marks; an item of the second one
 * takes those of the item it is paired with. A pair is told by its mark too, never by its
 * colour alone.
 */

const TILE =
  'qd-answer flex w-full min-w-0 items-center gap-[0.5em] rounded-[0.75em] px-[0.7em] py-[0.35em] text-left font-semibold [text-shadow:none]';

/** Both lists of a match, in the order the item gives them. */
export const sidesOf = (i: LiveInteraction): [LiveChoice[], LiveChoice[]] => [
  i.choices.filter((c) => c.set !== 1),
  i.choices.filter((c) => c.set === 1),
];

/** A pair as an answer says it: the first list's item, then the second's. */
const pairOf = (left: string, right: string) => `${left} ${right}`;

/** What each item of the first list is paired with, by its id. */
export const pairsIn = (values: readonly LiveValue[]): Map<string, string> =>
  new Map(values.map((v) => String(v).split(' ') as [string, string]));

/** An item: with the mark of a pair (`as`, the first list's item), or plain. */
function Tile({
  choice,
  as,
  index,
  className,
  children,
  onClick,
  pressed,
  label,
}: {
  choice: LiveChoice;
  as?: LiveChoice;
  /** The pair's place, for a theme that marks by letters or numbers. */
  index?: number;
  className?: string;
  children?: ReactNode;
  /** A tile to tap, and whether it is held. */
  onClick?: () => void;
  pressed?: boolean;
  label?: string;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      {...editable(`option:${choice.id}`)}
      data-color={as?.color}
      className={cn(
        TILE,
        as
          ? [
              COLOR_FG[as.color ?? ''] ?? 'text-white',
              COLOR_BG[as.color ?? ''] ?? OPTION_BG_FALLBACK,
            ]
          : 'bg-card text-card-foreground border-input border',
        BACKDROP_EDGE,
        className,
      )}
    >
      {as ? (
        <span aria-hidden className="shrink-0 text-[1.25em] leading-none">
          <ShapeIcon shape={as.shape} slot={as.color} index={index} />
        </span>
      ) : null}
      <Markdown
        profile="inline"
        className="min-w-0 flex-1 leading-[1.1em] [overflow-wrap:anywhere]"
      >
        {choice.text}
      </Markdown>
      {children}
    </Tag>
  );
}

/** One row per pair of places: the first list's item, and the second's beside it. */
function Rows({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('qd-answers grid w-full grid-cols-2 gap-y-[0.5em]', className)}>
      {children}
    </div>
  );
}

/** Longer texts take a smaller size, so that a row keeps its height. */
const LONG = 18;
const sizeOf = (choices: readonly LiveChoice[]) =>
  choices.some((c) => c.text.length > LONG) ? 'text-[0.95em]' : 'text-[1.05em]';

/** The two lists while the question runs: nothing says which go together. */
export function MatchLists({
  interaction,
  size,
}: {
  interaction: LiveInteraction;
  size: 'screen' | 'console' | 'phone';
}) {
  const [lefts, rights] = sidesOf(interaction);
  return (
    <Rows
      className={cn(
        size === 'phone' ? 'gap-x-[0.6em]' : 'max-w-[60em] gap-x-[3em]',
        size === 'phone' ? 'text-[0.95em]' : sizeOf(interaction.choices),
      )}
    >
      {lefts.map((left, i) => (
        <Row key={left.id}>
          <Tile choice={left} as={left} index={i} className="min-h-[2.5em]" />
          {rights[i] ? <Tile choice={rights[i]} className="min-h-[2.5em]" /> : <span />}
        </Row>
      ))}
    </Rows>
  );
}

const Row = ({ children }: { children: ReactNode }) => <div className="contents">{children}</div>;

/**
 * The phone's control: an item of one list tapped, then the one it goes with. A paired item
 * tapped is free again. Once a pair is made, the next item to pair is held already: a tap on
 * it confirms it, only a second one lets it go.
 */
export function MatchPicker({
  interaction,
  pairs,
  onChange,
}: {
  interaction: LiveInteraction;
  /** The pairs made so far, as the answer says them. */
  pairs: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation('live');
  const [held, setHeldId] = useState<string | null>(null);
  // Held by the control, not by a tap: most people tap it all the same before its match.
  const [offered, setOffered] = useState(false);
  const setHeld = (id: string | null, byControl = false) => {
    setHeldId(id);
    setOffered(byControl);
  };
  const [lefts, rights] = sidesOf(interaction);
  const made = pairsIn(pairs);
  const madeOf = new Map([...made].map(([left, right]) => [right, left]));
  const isRight = (id: string) => rights.some((c) => c.id === id);
  const write = (next: Map<string, string>) =>
    onChange([...next].map(([left, right]) => pairOf(left, right)));

  const tap = (id: string) => {
    const next = new Map(made);
    const left = isRight(id) ? madeOf.get(id) : id;
    if (held && isRight(held) !== isRight(id)) {
      // The pair: whatever either was paired with is free.
      const [l, r] = isRight(id) ? [held, id] : [id, held];
      for (const [a, b] of made) if (a === l || b === r) next.delete(a);
      next.set(l, r);
      write(next);
      setHeld(lefts.find((c) => !next.has(c.id))?.id ?? null, true);
    } else if (left && next.has(left)) {
      next.delete(left);
      write(next);
      setHeld(left);
    } else {
      setHeld(held === id && !offered ? null : id);
    }
  };
  const label = (choice: LiveChoice, other: LiveChoice | undefined) =>
    other
      ? t('match.paired', { item: choiceLabel(choice), other: choiceLabel(other) })
      : choiceLabel(choice);
  // Five pairs and more: lower tiles, closer, so that a small phone holds them all.
  const many = lefts.length > 4;
  const tile = cn(
    'cursor-pointer transition active:scale-[0.98]',
    many ? 'min-h-[clamp(2.4em,5.5dvh,3.2em)] py-[0.2em]' : 'min-h-[2.9em]',
  );

  return (
    <Rows // The room a held tile's ring takes, which the answer zone would clip.
      className={cn(
        'gap-x-[0.6em] p-[0.3em]',
        many ? 'gap-y-[0.35em] text-[0.85em]' : 'text-[0.95em]',
      )}
    >
      {lefts.map((left, i) => {
        const right = rights[i];
        const mate = rights.find((c) => c.id === made.get(left.id));
        const owner = right && lefts.find((c) => c.id === madeOf.get(right.id));
        return (
          <Row key={left.id}>
            <Tile
              choice={left}
              as={left}
              index={i}
              onClick={() => tap(left.id)}
              pressed={held === left.id}
              label={label(left, mate)}
              className={cn(tile, held === left.id && PICKED_RING)}
            >
              {mate ? (
                <span aria-hidden className="shrink-0">
                  ✓
                </span>
              ) : null}
            </Tile>
            {right ? (
              <Tile
                choice={right}
                as={owner}
                index={owner ? lefts.indexOf(owner) : undefined}
                onClick={() => tap(right.id)}
                pressed={held === right.id}
                label={label(right, owner)}
                className={cn(tile, held === right.id && PICKED_RING)}
              />
            ) : (
              <span />
            )}
          </Row>
        );
      })}
    </Rows>
  );
}

/** Each item beside the one it goes with, on the room's screens, with how many made the pair. */
export function MatchedRows({
  interaction,
  correct,
  counts,
  answered,
}: {
  interaction: LiveInteraction;
  correct: LiveValue[];
  counts?: Record<string, number>;
  answered: number;
}) {
  const { t } = useTranslation('live');
  const [lefts, rights] = sidesOf(interaction);
  const key = pairsIn(correct);
  return (
    <Rows className={cn('qd-reveal max-w-[60em]', sizeOf(interaction.choices))}>
      {lefts.map((left, i) => {
        const right = rights.find((c) => c.id === key.get(left.id));
        const found = right ? (counts?.[pairOf(left.id, right.id)] ?? 0) : 0;
        return (
          <Row key={left.id}>
            <div className="flex min-w-0 items-center">
              <Tile choice={left} as={left} index={i} className="min-h-[2.5em]" />
              {/* The link, in the pair's colour, across the gap between the two lists. */}
              <span
                aria-hidden
                className={cn('h-[0.3em] w-[1.5em] shrink-0', COLOR_BG[left.color ?? ''])}
              />
            </div>
            <div className="flex min-w-0 items-center">
              <span
                aria-hidden
                className={cn('h-[0.3em] w-[1.5em] shrink-0', COLOR_BG[left.color ?? ''])}
              />
              {right ? (
                <Tile choice={right} as={left} index={i} className="min-h-[2.5em]">
                  {answered > 0 ? (
                    <span className="ml-auto shrink-0 tabular-nums">
                      <span aria-hidden>{t('match.found', { count: found, total: answered })}</span>
                      <span className="sr-only">
                        {t('match.foundLabel', { count: found, total: answered })}
                      </span>
                    </span>
                  ) : null}
                </Tile>
              ) : null}
            </div>
          </Row>
        );
      })}
    </Rows>
  );
}

/** On the phone: each right pair, whether this participant made it, and what they made instead. */
export function MatchResult({
  interaction,
  correct,
  yourPairs,
}: {
  interaction: LiveInteraction;
  correct: LiveValue[];
  /** Null when they gave no answer: only the right pairs are said. */
  yourPairs: string[] | null;
}) {
  const { t } = useTranslation('live');
  const [lefts, rights] = sidesOf(interaction);
  const key = pairsIn(correct);
  const yours = yourPairs && pairsIn(yourPairs);
  const right = (id: string | undefined) => rights.find((c) => c.id === id);
  return (
    <ul className={cn('qd-answers flex w-full flex-col text-left', BACKDROP_PANEL)}>
      {lefts.map((left, i) => {
        const good = right(key.get(left.id));
        const given = right(yours?.get(left.id));
        const found = !!good && given?.id === good.id;
        return (
          <li
            key={left.id}
            data-correct={yours ? found : undefined}
            className="flex items-start gap-[0.6em] border-t py-[0.5em] leading-snug first:border-t-0"
          >
            <span
              aria-hidden
              className={cn('shrink-0 text-[1.25em] leading-none', COLOR_TEXT[left.color ?? ''])}
            >
              <ShapeIcon shape={left.shape} slot={left.color} index={i} />
            </span>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="font-semibold">
                <Markdown profile="inline" className="inline">
                  {left.text}
                </Markdown>
                {' → '}
                <Markdown profile="inline" className="inline">
                  {good?.text ?? ''}
                </Markdown>
              </span>
              {yours && !found ? (
                <p className="text-destructive text-[0.85em]">
                  {given ? (
                    <>
                      {t('reveal.yourAnswer')}{' '}
                      <Markdown profile="inline" className="inline">
                        {given.text}
                      </Markdown>
                    </>
                  ) : (
                    t('match.none')
                  )}
                </p>
              ) : null}
            </div>
            {yours ? (
              <span className={cn('shrink-0', found ? 'text-success-text' : 'text-destructive')}>
                <span aria-hidden>{found ? '✓' : '✗'}</span>
                <span className="sr-only">{t(found ? 'match.right' : 'match.wrong')}</span>
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
