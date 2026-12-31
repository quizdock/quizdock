import type { ThemeOverrides, Typography } from '@quiz-dock/contracts';
import type { ThemeBlock, ThemeTypography } from '../quizzes/portable/quiz-bundle.schema';

/** The shipped fonts the releases before `themeTypography` refuse by name. */
const LATER_FONTS = new Set(['onest']);

/** A theme as it leaves: its block, readable by every release, and its typography beside. */
export function splitTypography(block: ThemeBlock | undefined): {
  theme?: ThemeBlock;
  themeTypography?: ThemeTypography;
} {
  if (!block) return {};
  if ('builtin' in block) return { theme: block };
  const { typography, font, ...overrides } = block.overrides as ThemeOverrides;
  const later = font && 'builtin' in font && LATER_FONTS.has(font.builtin) ? font.builtin : null;
  const beside: ThemeTypography = { ...typography, ...(later ? { font: later } : {}) };
  return {
    theme: {
      ...block,
      overrides: { ...overrides, ...(font && !later ? { font } : {}) } as typeof block.overrides,
    },
    ...(Object.keys(beside).length ? { themeTypography: beside } : {}),
  };
}

/** The same theme back in one piece, as it enters. */
export function joinTypography(
  block: ThemeBlock | undefined,
  beside: ThemeTypography | undefined,
): ThemeBlock | undefined {
  if (!block || 'builtin' in block || !beside) return block;
  const { font, ...typography } = beside;
  return {
    ...block,
    overrides: {
      ...block.overrides,
      ...(font ? { font: { builtin: font } } : {}),
      ...(Object.keys(typography).length ? { typography: typography as Partial<Typography> } : {}),
    } as typeof block.overrides,
  };
}
