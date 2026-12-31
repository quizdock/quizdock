import { repositoryFrom } from './former-address';
import { repositoryAt } from './store-address';

describe('The repository of a source', () => {
  const alice = { host: 'github.com', vendor: 'alice' };

  it('is in the address of its index on its forge, and nowhere else', () => {
    const release = 'alice/quizzes/releases/download/quizzes/index.json';
    expect(repositoryAt(alice, `https://github.com/${release}`)).toBe('quizzes');
    for (const other of [
      `https://mirror.example/${release}`,
      'https://github.com/alice/index.json',
      'https://github.com/alicette/quizzes/index.json',
      'https://github.com/bob/quizzes/index.json',
    ])
      expect(repositoryAt(alice, other)).toBeNull();
  });

  it('else is its home page, when that is a repository of the account', () => {
    for (const home of ['https://github.com/alice/quizzes', 'https://github.com/alice/quizzes/'])
      expect(repositoryFrom(alice, home)).toBe('quizzes');
    for (const other of ['https://github.com/alice/quizzes/wiki', 'https://alice.example', null])
      expect(repositoryFrom(alice, other)).toBeNull();
  });
});
