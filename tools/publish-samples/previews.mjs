// Gives each sample of a collection its picture, preview.webp, next to quiz.json:
// its cover, or the background of its opening step, cropped to 16:9. A store
// shows it on the quiz's card. Run in a container with ffmpeg (see run.sh).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 500 * 1024; // the store's limit
const SIZE = '1280:720';
const root = process.argv[2];

let written = 0;
for (const name of readdirSync(root).sort()) {
  const folder = join(root, name);
  if (!existsSync(join(folder, 'quiz.json'))) continue;
  const { quiz, steps = [] } = JSON.parse(readFileSync(join(folder, 'quiz.json'), 'utf8'));
  const image = quiz.cover ?? steps[0]?.background?.image;
  const out = join(folder, 'preview.webp');
  rmSync(out, { force: true });
  rmSync(join(folder, 'preview.png'), { force: true });
  if (!image || !existsSync(join(folder, image))) {
    console.warn(`${name}: no cover and no opening picture, left without a preview`);
    continue;
  }
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    join(folder, image),
    '-vf',
    `scale=${SIZE}:force_original_aspect_ratio=increase,crop=${SIZE}`,
    '-frames:v',
    '1',
    '-c:v',
    'libwebp',
    '-q:v',
    '80',
    out,
  ]);
  if (statSync(out).size > MAX_BYTES) {
    rmSync(out);
    console.warn(`${name}: its picture stays over ${MAX_BYTES / 1024} kB, left without a preview`);
    continue;
  }
  written++;
}
console.log(`${written} previews written`);
