import { z } from 'zod';

/**
 * How a font is set, for the instance's look and for a quiz theme alike (docs/look.md,
 * docs/themes.md). Every setting is relative: a size, a line, a space follows the text it is
 * for, whatever the screen.
 */
export const TYPOGRAPHY_RANGES = {
  /** The glyphs' size in their line, in % (`size-adjust`): a font that looks small, or large. */
  sizeAdjust: { min: 80, max: 130, step: 1 },
  /** The height of the lines, in % of what each text has by itself. */
  leading: { min: 80, max: 140, step: 5 },
  /** Between the letters, in hundredths of the text's size. */
  tracking: { min: -5, max: 10, step: 1 },
  textWeight: { min: 300, max: 600, step: 50 },
  titleWeight: { min: 500, max: 900, step: 50 },
  /** What is read from afar: a PIN, a score, a rank, the time left. */
  figureWeight: { min: 500, max: 900, step: 50 },
} as const;
export type TypographySetting = keyof typeof TYPOGRAPHY_RANGES;
export const TYPOGRAPHY_SETTINGS = Object.keys(TYPOGRAPHY_RANGES) as TypographySetting[];

const within = (setting: TypographySetting) =>
  z.number().int().min(TYPOGRAPHY_RANGES[setting].min).max(TYPOGRAPHY_RANGES[setting].max);

export const typographySchema = z
  .object({
    sizeAdjust: within('sizeAdjust'),
    leading: within('leading'),
    tracking: within('tracking'),
    textWeight: within('textWeight'),
    titleWeight: within('titleWeight'),
    figureWeight: within('figureWeight'),
  })
  .strict();
export type Typography = z.infer<typeof typographySchema>;

export const DEFAULT_TYPOGRAPHY: Typography = {
  sizeAdjust: 100,
  leading: 100,
  tracking: 0,
  textWeight: 400,
  titleWeight: 700,
  figureWeight: 900,
};
