import {
  type LiveInteraction,
  type LiveQuestionMedia,
  parseMediaRatio,
  type MediaStyle,
} from '@quiz-dock/contracts';
import { type CSSProperties, useState } from 'react';
import { answersArePictures } from '../interaction';
import { serverNow } from '../clock';

/** A box its frame measures itself against (container query units). */
export const SIZE_CONTAINER: CSSProperties = { containerType: 'size' };

/**
 * Where a picture or a video stands in its box (SPECIFICATIONS-QUESTION-PICTURE): with a
 * ratio, the largest frame of it the box allows, centred — the box is a size container;
 * without one, the whole box. How it fills that frame, and where it is cropped.
 */
export function mediaFrame(style: MediaStyle | undefined, cover: boolean) {
  const ratio = cover ? null : parseMediaRatio(style?.ratio);
  return {
    ratio,
    box: ratio ? SIZE_CONTAINER : undefined,
    frame: ratio
      ? ({
          position: 'absolute',
          inset: 0,
          margin: 'auto',
          width: `min(100cqw, calc(100cqh * ${ratio}))`,
          height: `min(100cqh, calc(100cqw / ${ratio}))`,
        } satisfies CSSProperties)
      : undefined,
    fill: cover || style?.fit === 'cover' ? ('cover' as const) : ('contain' as const),
    focus: style?.focus,
  };
}

/** A picture's progressive reveal: when the answers open (server clock) and over how long. */
export interface Reveal {
  startAt: number;
  durationS: number;
  paused: boolean;
}

/**
 * The reveal as a style: blurred until the answers open, sharp `durationS` seconds later.
 * Its delay is read once, as the picture appears: computed again, it would jump. So each
 * question's picture is an element of its own (a `key`): kept from the one before, its
 * animation is over and it shows sharp.
 * Still (a preview): the blurred start.
 */
export function useRevealStyle(reveal: Reveal | null | undefined, still: boolean) {
  const [delayS] = useState(() => (reveal ? (reveal.startAt - serverNow()) / 1000 : 0));
  if (!reveal) return undefined;
  if (still) {
    return {
      filter: 'blur(var(--qd-reveal-blur))',
      transform: 'scale(1.08)',
    } satisfies CSSProperties;
  }
  return {
    animation: `qd-reveal ${reveal.durationS}s linear ${delayS}s both`,
    animationPlayState: reveal.paused ? 'paused' : 'running',
  } satisfies CSSProperties;
}

/** How much a revealing picture starts blurred: this share of its drawn short side. */
const REVEAL_BLUR_SHARE = 0.06;

/**
 * The `ref` of a revealing `<img>`: its blur follows the size the picture is drawn at, so a
 * phone's small one and the projection's large one are as hard to recognise at any moment.
 */
export function fitRevealBlur(img: HTMLImageElement | null) {
  if (!img) return;
  const measure = () => {
    const { clientWidth: w, clientHeight: h, naturalWidth: nw, naturalHeight: nh } = img;
    // Not loaded or not laid out yet: the stylesheet's blur, nothing to recognise.
    if (!w || !h || !nw || !nh) return;
    // Fitted whole, the picture leaves bands in its box: they are not part of it.
    const scale = Math.min(w / nw, h / nh);
    const cover = getComputedStyle(img).objectFit === 'cover';
    const side = cover ? Math.min(w, h) : Math.min(nw, nh) * scale;
    img.style.setProperty('--qd-reveal-blur', `${(side * REVEAL_BLUR_SHARE).toFixed(1)}px`);
  };
  measure();
  img.addEventListener('load', measure);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  observer?.observe(img);
  return () => {
    img.removeEventListener('load', measure);
    observer?.disconnect();
  };
}

/** A question's reveal while it is open, if its picture asks for one. */
export function revealOf(
  question: { media?: LiveQuestionMedia | null; startedAt: number },
  paused: boolean,
): Reveal | null {
  const revealS = question.media?.style?.revealS;
  if (!revealS || question.media?.visual?.kind !== 'image') return null;
  return { startAt: question.startedAt, durationS: revealS, paused };
}

/**
 * A question's picture once its answer is out: sharp, its sound left out, for the room
 * to check the answer against it — the question may have closed before its reveal was
 * over, everyone having answered. A picture only: a video or a sound would play again
 * over the answer. None for an image choice, whose pictures are its answers.
 */
export function answerPicture(question: {
  interaction: LiveInteraction;
  media?: LiveQuestionMedia | null;
}): LiveQuestionMedia | null {
  const media = question.media;
  if (answersArePictures(question.interaction) || media?.visual?.kind !== 'image') return null;
  return { ...media, audio: null };
}
