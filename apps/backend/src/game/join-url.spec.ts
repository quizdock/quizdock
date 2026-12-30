import { normalizeBaseUrl } from './game.engine';

describe('normalizeBaseUrl (host:join-url)', () => {
  it('keeps scheme, host and port only', () => {
    expect(normalizeBaseUrl('http://192.168.1.103:15173')).toBe('http://192.168.1.103:15173');
    expect(normalizeBaseUrl('https://quiz.example.org/')).toBe('https://quiz.example.org');
    expect(normalizeBaseUrl('https://quiz.example.org/some/path')).toBe('https://quiz.example.org');
    expect(normalizeBaseUrl('  192.168.1.5:18081  ')).toBe('http://192.168.1.5:18081');
    expect(normalizeBaseUrl('quiz.local')).toBe('http://quiz.local');
  });

  it('refuses junk, credentials, a query or a fragment, and maps empty to empty', () => {
    expect(normalizeBaseUrl('')).toBe('');
    expect(normalizeBaseUrl('not a url')).toBe('');
    expect(normalizeBaseUrl('http://user:pw@host')).toBe('');
    expect(normalizeBaseUrl('https://quiz.example.org/?x=1')).toBe('');
    expect(normalizeBaseUrl('https://quiz.example.org/#y')).toBe('');
  });
});
