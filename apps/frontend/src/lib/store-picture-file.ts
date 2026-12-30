import { encodeWebp } from './media-convert';
import { MediaCheckError } from './media-prepare';

/** What the store takes for a picture: 1280 × 720 at most, 500 kB. */
const WIDTH = 1280;
const HEIGHT = 720;
const MAX_BYTES = 500 * 1024;

/** The part of a picture its 16:9 frame shows (`object-cover`), and the size it is kept at: never enlarged. */
export function framed({ width, height }: { width: number; height: number }) {
  const scale = Math.max(WIDTH / width, HEIGHT / height);
  const [w, h] = [Math.round(WIDTH / scale), Math.round(HEIGHT / scale)];
  const down = Math.min(1, scale);
  return {
    x: Math.round((width - w) / 2),
    y: Math.round((height - h) / 2),
    w,
    h,
    width: Math.max(1, Math.round(w * down)),
    height: Math.max(1, Math.round(h * down)),
  };
}

/** One of the host's pictures as the store shows it: cut to its frame, reduced, in WebP. */
export async function storePicture(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new MediaCheckError('media.cannot_read');
  const whole = await createImageBitmap(await res.blob()).catch(() => {
    throw new MediaCheckError('media.cannot_read');
  });
  const { x, y, w, h, width, height } = framed(whole);
  const cut = await createImageBitmap(whole, x, y, w, h);
  whole.close();
  // A picture full of detail may still be too heavy: smaller, then.
  let picture = await encodeWebp(cut, width, height);
  for (let less = 0.75; picture.size > MAX_BYTES && less > 0.2; less *= 0.75)
    picture = await encodeWebp(cut, Math.round(width * less), Math.round(height * less));
  cut.close();
  return picture;
}
