import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLanguage, wordsOf } from './text-language';

const SAMPLES = join(__dirname, '../../../backend/samples');
type Texts = { [key: string]: string | Texts };
const flat = (texts: Texts): string[] =>
  Object.values(texts).flatMap((t) => (typeof t === 'string' ? [t] : flat(t)));

// The backend's folder is not in the frontend's container.
describe.skipIf(!existsSync(SAMPLES))('the language of a text, on the sample quiz', () => {
  const dir = join(SAMPLES, 'solar-system/locales');
  const quizzes = (existsSync(dir) ? readdirSync(dir) : []).map((file) => {
    const { steps } = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { steps: Texts };
    return [file.replace('.json', ''), flat(steps)] as const;
  });

  it.each(quizzes)('%s: matches its own, and is never named another', async (lang, lines) => {
    expect(await checkLanguage(lines.join('\n'), lang)).toEqual({ state: 'same' });
    for (const [other] of quizzes.filter(([l]) => l.split('-')[0] !== lang.split('-')[0])) {
      const said = await checkLanguage(lines.join('\n'), other);
      if (said.state === 'other') expect(said.language.split('-')[0]).toBe(lang.split('-')[0]);
      else expect(said.state).not.toBe('same');
    }
  });
});

describe('the language of a text', () => {
  const FRENCH = `Quelle est la plus grande planète du système solaire ?
Vénus est plus chaude que Mercure, alors qu’elle est plus loin du Soleil.
Comment s’appelle le robot qui s’est posé sur Mars en février ?`;

  it('names the language it reads, says it matches, or says nothing', async () => {
    expect(await checkLanguage(FRENCH, 'en')).toEqual({ state: 'other', language: 'fr' });
    expect(await checkLanguage(FRENCH, 'fr-CA')).toEqual({ state: 'same' });
    // Too short, or a language it does not know: silent.
    expect(await checkLanguage('Paris ?\nLyon\nNice', 'en')).toEqual({ state: 'unsure' });
    expect(await checkLanguage(FRENCH, 'br')).toEqual({ state: 'unsure' });
  });

  it('reads the words of a quiz, not its marks, links nor variables', () => {
    expect(
      wordsOf({
        slides: [
          {
            blocks: [
              { type: 'heading', text: '{title}' },
              { type: 'text', md: '# Hello **you**' },
            ],
          },
        ],
        questions: [
          {
            prompt: 'Where? ![a map](/api/v1/media/X)',
            answerExplanation: 'See [this](https://a.example)',
            options: [{ text: 'Here' }, { text: '' }],
            hint: { text: 'North', penaltyPct: 10 },
          },
        ],
      }),
    ).toBe('Hello you\nWhere? a map\nSee this\nHere\nNorth');
  });
});
