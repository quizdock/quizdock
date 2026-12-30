import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import { LanguageLabel } from './language-label';
import { QuizPicture } from './quiz-picture';

const said = (language: string, short = false) =>
  render(<LanguageLabel language={language} short={short} before="· " />).container;

describe('a language, wherever one is shown', () => {
  it('is said in its own words, or by its code', () => {
    expect(said('fr')).toHaveTextContent('· Français');
    expect(said('fr', true)).toHaveTextContent('· FR');
  });

  it('several are one word, or one icon that says it', () => {
    expect(said('mul')).toHaveTextContent('· Multilingual');
    said('mul', true);
    expect(screen.getByRole('img', { name: 'Multilingual' })).toBeInTheDocument();
  });

  it('nothing at all is shown for one not said, nor its label on a picture', () => {
    expect(said('und')).toBeEmptyDOMElement();
    render(<QuizPicture language="und">picture</QuizPicture>);
    expect(screen.queryByTestId('quiz-language')).toBeNull();
  });
});
