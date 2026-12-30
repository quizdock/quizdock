import { describe, expect, it } from 'vitest';
import texts from './__fixtures__/quiz-texts.json';
import { checkLanguage, wordsOf } from './text-language';

/** One quiz's texts, in every language of the interface. */
const quizzes = Object.entries(texts);

describe('the language of a text, on one quiz in every language', () => {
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
  it('is compared with nothing when several are said, or none', async () => {
    for (const said of ['mul', 'und'])
      expect(
        await checkLanguage('Un texte en français, assez long pour être reconnu. '.repeat(5), said),
      ).toEqual({ state: 'same' });
  });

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

  it('never names a writing it does not know: only that it is not the one said', async () => {
    const HEBREW = `מהי עיר הבירה של צרפת, ומה שמו של הנהר הגדול שעובר במרכז העיר הזאת?
איזה כוכב לכת הוא הגדול ביותר במערכת השמש שלנו, וכמה ירחים סובבים סביבו?
מי כתב את הספר המפורסם הזה לפני יותר ממאה שנה, ובאיזו שפה הוא נכתב במקור?`;
    const GEORGIAN = `რომელია საფრანგეთის დედაქალაქი და რა ჰქვია იმ დიდ მდინარეს, რომელიც მის ცენტრში მიედინება?
რომელი პლანეტაა ყველაზე დიდი მზის სისტემაში და რამდენი თანამგზავრი ჰყავს მას?
ვინ დაწერა ეს ცნობილი წიგნი ას წელზე მეტი ხნის წინ და რომელ ენაზე?`;
    for (const text of [HEBREW, GEORGIAN])
      expect(await checkLanguage(text, 'en')).toEqual({ state: 'wrong' });
    expect(await checkLanguage(HEBREW, 'he')).toEqual({ state: 'unsure' });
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
