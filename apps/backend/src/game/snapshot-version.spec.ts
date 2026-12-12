import { SNAPSHOT_VERSION, readArchivedSnapshot, readSnapshot } from './snapshot-version';

describe('a stored snapshot (SPECIFICATIONS-STEP-MODEL §7)', () => {
  const stored = {
    quizId: 'quiz-1',
    title: 'Quiz',
    questions: [{ orderIndex: 0, prompt: 'Q ?', type: 'single_choice' }],
    slides: [],
  };

  it('one written before the version existed is read as version 1, untouched', () => {
    expect(SNAPSHOT_VERSION).toBe(1);
    expect(readSnapshot(stored)).toBe(stored);
    expect(readSnapshot({ ...stored, version: 1 })).toEqual({ ...stored, version: 1 });
  });

  it('one from a later release is read as it is', () => {
    const later = { ...stored, version: SNAPSHOT_VERSION + 1, added: true };
    expect(readSnapshot(later)).toBe(later);
  });

  it('nothing stored, or not a snapshot: none for a game, an empty one for the history', () => {
    for (const nothing of [null, undefined, 'x', 3, []]) {
      expect(readSnapshot(nothing)).toBeNull();
      expect(readArchivedSnapshot(nothing)).toEqual({});
    }
  });

  it('the history reads the title and the questions of an archived one', () => {
    const archived = readArchivedSnapshot(stored);
    expect(archived.title).toBe('Quiz');
    expect(archived.questions?.map((q) => q.prompt)).toEqual(['Q ?']);
  });
});
