import { DEFAULT_TYPOGRAPHY, type Typography } from '@quiz-dock/contracts';

/** The lines each named text size has by itself, as a share of the size (Tailwind's). */
const LINES: Record<string, number> = {
  '--text-xs--line-height': 1 / 0.75,
  '--text-sm--line-height': 1.25 / 0.875,
  '--text-base--line-height': 1.5,
  '--text-lg--line-height': 1.75 / 1.125,
  '--text-xl--line-height': 1.75 / 1.25,
  '--text-2xl--line-height': 2 / 1.5,
  '--text-3xl--line-height': 2.25 / 1.875,
  '--text-4xl--line-height': 2.5 / 2.25,
  '--leading-tight': 1.25,
  '--leading-snug': 1.375,
  '--leading-normal': 1.5,
  '--leading-relaxed': 1.625,
};

const round = (n: number) => String(+n.toFixed(4));

/**
 * The tokens a typography sets, on the document for the instance's look or around a live
 * screen for a quiz's theme: every weight and line of the interface comes from them, none is
 * written by hand. All are given each time, so a theme owes nothing to the look around it.
 */
export function typographyVars(
  typography: Typography = DEFAULT_TYPOGRAPHY,
): Record<string, string> {
  const { leading, tracking, textWeight, titleWeight, figureWeight } = typography;
  const between = (share: number) =>
    String(Math.round(textWeight + (titleWeight - textWeight) * share));
  return {
    '--font-weight-normal': String(textWeight),
    '--font-weight-medium': between(1 / 3),
    '--font-weight-semibold': between(2 / 3),
    '--font-weight-bold': String(titleWeight),
    '--font-weight-black': String(figureWeight),
    '--type-tracking': tracking === 0 ? 'normal' : `${tracking / 100}em`,
    '--type-leading': round((1.5 * leading) / 100),
    ...Object.fromEntries(
      Object.entries(LINES).map(([name, share]) => [name, round((share * leading) / 100)]),
    ),
  };
}
