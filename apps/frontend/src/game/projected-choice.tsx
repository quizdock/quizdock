import type { PublicOption, QuestionRevealPayload } from '@quiz-dock/contracts';
import { m } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { ShapeIcon } from '@/components/shape-icon';
import { COLOR_BG, COLOR_FG, OPTION_BG_FALLBACK } from '@/lib/option-style';
import { cn } from '@/lib/utils';
import { OptionGrid } from './live-components';
import { useMotionLevel } from './motion/level';
import { EASE_OUT, useMotion } from './motion/tokens';
import { BACKDROP_EDGE } from './surface';

/** Only the chart yields space. Measure the remaining room after the prompt,
 * tiles and explanation have taken their natural height, including wrapped text. */
export function ProjectedChoice({
  options,
  reveal,
}: {
  options: PublicOption[];
  reveal: QuestionRevealPayload;
}) {
  const area = useRef<HTMLDivElement>(null);
  const tiles = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);
  const level = useMotionLevel();
  const timing = useMotion();
  useLayoutEffect(() => {
    const box = area.current;
    const grid = tiles.current;
    if (!box || !grid || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const em = parseFloat(getComputedStyle(box).fontSize);
      setFits(
        box.clientHeight - grid.offsetHeight >= 7 * em &&
          box.clientWidth >= options.length * 4 * em,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [options.length]);

  const counts = options.map((o) => reveal.distribution[o.id] ?? 0);
  const peak = Math.max(1, ...counts);
  return (
    <div
      ref={area}
      className="@container flex w-full flex-auto flex-col items-center justify-center"
    >
      {fits && (
        <div
          className="qd-answer-chart mb-[1em] flex min-h-0 max-h-[11em] w-full max-w-[36em] flex-1 justify-center gap-[0.8em] [contain:size]"
          aria-hidden
        >
          {options.map((option, index) => (
            <div key={option.id} className="flex max-w-[5.5em] min-w-0 flex-1 flex-col pt-[1.8em]">
              <div className="relative min-h-0 flex-1">
                <m.div
                  className={cn(
                    'absolute inset-x-0 bottom-0 rounded-t-[0.45em]',
                    COLOR_BG[option.color] ?? OPTION_BG_FALLBACK,
                  )}
                  initial={level === 'full' ? { height: '0%' } : false}
                  animate={{ height: `${(counts[index] / peak) * 100}%` }}
                  transition={{
                    delay: level === 'full' ? timing.enterDelay + timing.stagger : 0,
                    duration: level === 'full' ? timing.move : 0,
                    ease: EASE_OUT,
                  }}
                >
                  <span className="absolute inset-x-0 bottom-full text-center text-[1.4em] font-bold leading-[1.25] tabular-nums">
                    {counts[index]}
                  </span>
                </m.div>
              </div>
              {/* A separate key keeps even an empty bar identifiable. */}
              <div
                className={cn(
                  'flex h-[1.55em] shrink-0 items-center justify-center rounded-b-[0.3em] shadow-[inset_0_0_0_2em_#0002] [text-shadow:none]',
                  COLOR_BG[option.color] ?? OPTION_BG_FALLBACK,
                  COLOR_FG[option.color],
                  BACKDROP_EDGE,
                )}
              >
                <ShapeIcon shape={option.shape} slot={option.color} index={index} />
              </div>
            </div>
          ))}
        </div>
      )}
      <div
        ref={tiles}
        className="w-full shrink-0 text-[1.2em] [@media(max-height:30rem)]:text-[1em] @max-[34rem]:text-[0.9em]"
      >
        <OptionGrid
          options={options}
          correctIds={reveal.correctOptionIds ?? []}
          counts={reveal.distribution}
          projection={fits ? 'chart' : 'compact'}
        />
      </div>
    </div>
  );
}
