import {
  BUILTIN_THEME_VALUES,
  DEFAULT_TYPOGRAPHY,
  interfaceLookSchema,
  mergeTheme,
} from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { typographyVars } from './typography';

describe('typographyVars', () => {
  it('by default, the weights and lines the interface is drawn with', () => {
    expect(typographyVars()).toMatchObject({
      '--font-weight-normal': '400',
      '--font-weight-medium': '500',
      '--font-weight-semibold': '600',
      '--font-weight-bold': '700',
      '--font-weight-black': '900',
      '--type-tracking': 'normal',
      '--type-leading': '1.5',
      '--leading-tight': '1.25',
    });
  });

  it('every line grows together, the space between letters follows each text', () => {
    const vars = typographyVars({ ...DEFAULT_TYPOGRAPHY, leading: 120, tracking: 3 });
    expect(vars['--type-leading']).toBe('1.8');
    expect(vars['--leading-tight']).toBe('1.5');
    expect(vars['--type-tracking']).toBe('0.03em');
  });

  it('the weights between the text and the titles follow both', () => {
    const vars = typographyVars({ ...DEFAULT_TYPOGRAPHY, textWeight: 300, titleWeight: 900 });
    expect([vars['--font-weight-medium'], vars['--font-weight-semibold']]).toEqual(['500', '700']);
  });
});

describe('a theme’s typography', () => {
  it('changes a setting, the others follow the parent', () => {
    const merged = mergeTheme(BUILTIN_THEME_VALUES.kids, { typography: { leading: 110 } });
    expect(merged.typography).toEqual({ ...DEFAULT_TYPOGRAPHY, leading: 110 });
  });

  it('a look saved before it has the default', () => {
    const before = {
      primary: '#2b62ef',
      accent: '#2b62ef',
      font: { builtin: 'system' },
      radius: 'standard',
      showcase: { mode: 'none', size: 80, opacity: 0.06, picture: null },
    };
    expect(interfaceLookSchema.parse(before).typography).toEqual(DEFAULT_TYPOGRAPHY);
  });
});
