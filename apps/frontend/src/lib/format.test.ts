import { describe, expect, it } from 'vitest';
import { formatAgo, formatBytes, formatMinutesSeconds, formatSeconds } from './format';

describe('format', () => {
  it('writes sizes in the unit that reads best', () => {
    expect(formatBytes(512, 'en')).toBe('512B');
    expect(formatBytes(2_400_000, 'en')).toBe('2.4 MB');
    expect(formatBytes(870_000, 'en')).toBe('870 kB');
    // French puts a narrow no-break space before the unit.
    expect(formatBytes(12_400_000, 'fr')).toBe('12\u202fMo');
  });

  it('writes seconds and minutes with the language’s own units', () => {
    expect(formatSeconds(12, 'en')).toBe('12 sec');
    expect(formatSeconds(1, 'en', 1)).toBe('1.0 sec');
    expect(formatSeconds(12, 'de')).toBe('12 Sek.');
    expect(formatSeconds(12, 'zh')).toBe('12秒');
    expect(formatMinutesSeconds(45, 'en')).toBe('45 sec');
    expect(formatMinutesSeconds(185, 'en')).toBe('3 min 05 sec');
  });

  it('says how long ago', () => {
    const now = Date.parse('2026-09-24T12:00:00Z');
    expect(formatAgo('2026-09-24T11:37:00Z', 'en', now)).toBe('23 minutes ago');
    expect(formatAgo('2026-09-23T12:00:00Z', 'en', now)).toBe('yesterday');
  });
});
