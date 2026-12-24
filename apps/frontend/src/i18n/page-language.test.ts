import { describe, expect, it } from 'vitest';
import './index';

describe('the OUST page language', () => {
  it('always starts in English and left-to-right', () => {
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });
});
