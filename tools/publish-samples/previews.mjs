// Gives each sample of a collection its picture, preview.png, next to quiz.json:
// its cover, or the background of its opening step, cropped to 16:9. A store
// shows it on the quiz's card. Run in a container with ffmpeg (see run.sh).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 500 * 1024; // the store's limit
const SIZES = ['1280:720', '960:540', '640:360'];
const root = process.argv[2];

let written = 0;
for (const name of readdirSync(root).sort()) {
  const folder = join(root, name);
  if (!existsSync(join(folder, 'quiz.json'))) continue;
  const { quiz, steps = [] } = JSON.parse(readFileSync(join(folder, 'quiz.json'), 'utf8'));
  const image = quiz.cover ?? steps[0]?.background?.image;
  const out = join(folder, 'preview.png');
  rmSync(out, { force: true });
  if (!image || !existsSync(join(folder, image))) {
    console.warn(`${name}: no cover and no opening picture, left without a preview`);
    continue;
  }
  // A photograph as a full-colour PNG is far over the limit: 256 colours, then smaller if need be.
  for (const size of SIZES) {
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-i',
      join(folder, image),
      '-vf',
      `scale=${size}:force_original_aspect_ratio=increase,crop=${size},split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=sierra2_4a`,
      '-frames:v',
      '1',
      '-update',
      '1',
      out,
    ]);
    if (statSync(out).size <= MAX_BYTES) break;
  }
  if (statSync(out).size > MAX_BYTES) {
    rmSync(out);
    console.warn(`${name}: its picture stays over ${MAX_BYTES / 1024} kB, left without a preview`);
    continue;
  }
  written++;
}
console.log(`${written} previews written`);
