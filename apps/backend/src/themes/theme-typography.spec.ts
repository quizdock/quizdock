import { type ThemeBlock, themeBlockSchema } from '../quizzes/portable/quiz-bundle.schema';
import { joinTypography, splitTypography } from './theme-typography';

const block = (overrides: object): ThemeBlock =>
  ({ name: 'Mine', parent: 'sober', overrides }) as unknown as ThemeBlock;

describe('a theme’s typography in a file', () => {
  const whole = block({
    accent: '#112233',
    font: { builtin: 'onest' },
    typography: { sizeAdjust: 110, leading: 120 },
  });

  it('leaves beside the theme, which keeps only what every release reads', () => {
    const { theme, themeTypography } = splitTypography(whole);
    expect(theme).toEqual(block({ accent: '#112233' }));
    expect(themeTypography).toEqual({ sizeAdjust: 110, leading: 120, font: 'onest' });
    expect(themeBlockSchema.safeParse(theme).success).toBe(true);
    // Inside the theme, an earlier release would refuse the whole file for it.
    expect(themeBlockSchema.safeParse(whole).success).toBe(false);
  });

  it('comes back whole', () => {
    const { theme, themeTypography } = splitTypography(whole);
    expect(joinTypography(theme, themeTypography)).toEqual(whole);
  });

  it('a font every release knows stays in its place, nothing is added beside', () => {
    const plain = block({ font: { builtin: 'inter' } });
    expect(splitTypography(plain)).toEqual({ theme: plain });
    expect(joinTypography(plain, undefined)).toEqual(plain);
  });

  it('a shipped theme goes by its name, whatever stands beside', () => {
    expect(splitTypography({ builtin: 'kids' })).toEqual({ theme: { builtin: 'kids' } });
    expect(joinTypography({ builtin: 'kids' }, { leading: 120 })).toEqual({ builtin: 'kids' });
    expect(splitTypography(undefined)).toEqual({});
  });
});
