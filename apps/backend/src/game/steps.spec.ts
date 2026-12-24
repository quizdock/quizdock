import type { GameMeta, QuizSnapshot } from './game.types';
import {
  advanceKey,
  canAdvance,
  liveStepKey,
  navFor,
  nextMusicPeriod,
  parseStepKey,
  phaseAfter,
  phasesOf,
  playedSteps,
  positionOf,
  sequenceOf,
  standingsFollow,
  stepAfter,
  stepKey,
  waitedStep,
} from './steps';

/** Two questions; slides before the first (s0), before the second (s1), after the last (s2). */
const snapshot = {
  questions: [{}, {}],
  slides: [{ beforeQuestionIndex: 0 }, { beforeQuestionIndex: 1 }, { beforeQuestionIndex: 2 }],
} as unknown as QuizSnapshot;

/** What the sequence reads of how a question plays: whether it has a right answer. */
const plays = (graded: boolean) => ({ interaction: { graded }, correct: [] });

const at = (state: string, currentIndex: number, over: Partial<GameMeta> = {}) =>
  ({ state, currentIndex, slideIndex: -1, reviewStep: '', ...over }) as GameMeta;

describe('steps', () => {
  it('writes and reads a step key', () => {
    expect(stepKey({ questionIndex: 3 })).toBe('q3');
    expect(stepKey({ slideIndex: 1 })).toBe('s1');
    expect(parseStepKey('s12')).toEqual({ slideIndex: 12 });
    expect(parseStepKey('q0')).toEqual({ questionIndex: 0 });
    expect(parseStepKey('x1')).toBeNull();
  });

  it('a media wait holds back the slide it precedes, else the question', () => {
    expect(waitedStep(at('MEDIA_LOADING', 1, { slideIndex: 1 }))).toEqual({
      questionIndex: 1,
      slideIndex: 1,
    });
    expect(waitedStep(at('MEDIA_LOADING', 1))).toEqual({ questionIndex: 1 });
    // The first slide of the quiz is a slide too.
    expect(waitedStep(at('MEDIA_LOADING', 0, { slideIndex: 0 }))).toEqual({
      questionIndex: 0,
      slideIndex: 0,
    });
  });

  describe('played steps', () => {
    it('counts a question once revealed, a slide once shown', () => {
      expect(playedSteps(at('ANSWERING', 0), snapshot)).toEqual(['s0']);
      expect(playedSteps(at('REVEAL', 0), snapshot)).toEqual(['s0', 'q0']);
      expect(playedSteps(at('SLIDE_SHOW', 1, { slideIndex: 1 }), snapshot)).toEqual([
        's0',
        'q0',
        's1',
      ]);
      expect(playedSteps(at('PODIUM', 2), snapshot)).toEqual(['s0', 'q0', 's1', 'q1', 's2']);
      expect(playedSteps(at('LOBBY', -1), snapshot)).toEqual([]);
    });

    it('lets the host go back from the live position, and forth while looking back', () => {
      expect(navFor(at('REVEAL', 1), snapshot)).toEqual({
        prev: { slideIndex: 1 },
        next: null,
        review: false,
      });
      expect(navFor(at('REVEAL', 1, { reviewStep: 'q0' }), snapshot)).toEqual({
        prev: { slideIndex: 0 },
        next: { slideIndex: 1 },
        review: true,
      });
      // At the podium: back to the last step played.
      expect(navFor(at('PODIUM', 2), snapshot).prev).toEqual({ slideIndex: 2 });
    });
  });
});

describe('the sequence of a game', () => {
  const shaped = (questions: number, anchors: number[]) =>
    ({
      questions: Array.from({ length: questions }, () => ({})),
      slides: anchors.map((beforeQuestionIndex) => ({ beforeQuestionIndex })),
    }) as unknown as QuizSnapshot;

  it('each question after the slides before it, the closing slides last', () => {
    expect(sequenceOf(shaped(2, [0, 1, 1, 2]))).toEqual([
      { questionIndex: 0, slideIndex: 0 },
      { questionIndex: 0 },
      { questionIndex: 1, slideIndex: 1 },
      { questionIndex: 1, slideIndex: 2 },
      { questionIndex: 1 },
      { questionIndex: 2, slideIndex: 3 },
    ]);
  });

  it('a quiz of questions only, of slides only, of nothing', () => {
    expect(sequenceOf(shaped(2, []))).toEqual([{ questionIndex: 0 }, { questionIndex: 1 }]);
    expect(sequenceOf(shaped(0, [0, 0]))).toEqual([
      { questionIndex: 0, slideIndex: 0 },
      { questionIndex: 0, slideIndex: 1 },
    ]);
    expect(sequenceOf(shaped(0, []))).toEqual([]);
  });

  it('the step after another, a slide told by its own index; nothing after the last', () => {
    const quiz = shaped(2, [0, 1, 1, 2]);
    expect(stepAfter(quiz, { slideIndex: 0 })).toEqual({ questionIndex: 0 });
    expect(stepAfter(quiz, { questionIndex: 0 })).toEqual({ questionIndex: 1, slideIndex: 1 });
    expect(stepAfter(quiz, { slideIndex: 1 })).toEqual({ questionIndex: 1, slideIndex: 2 });
    expect(stepAfter(quiz, { slideIndex: 2 })).toEqual({ questionIndex: 1 });
    expect(stepAfter(quiz, { questionIndex: 1 })).toEqual({ questionIndex: 2, slideIndex: 3 });
    expect(stepAfter(quiz, { slideIndex: 3 })).toBeNull();
    expect(stepAfter(shaped(2, []), { questionIndex: 1 })).toBeNull();
  });

  it('nothing after a step the quiz does not hold', () => {
    const quiz = shaped(2, [1]);
    expect(stepAfter(quiz, { questionIndex: 2 })).toBeNull();
    expect(stepAfter(quiz, { questionIndex: -1 })).toBeNull();
    expect(stepAfter(quiz, { slideIndex: 1 })).toBeNull();
    expect(stepAfter(quiz, { slideIndex: -1 })).toBeNull();
  });
});

describe('where a game stands', () => {
  it('a step and how far into it; nothing outside the sequence', () => {
    expect(positionOf(at('MEDIA_LOADING', 1, { slideIndex: 0 }))).toEqual({
      step: { questionIndex: 1, slideIndex: 0 },
      phase: 'mediaWait',
    });
    expect(positionOf(at('MEDIA_LOADING', 1))).toEqual({
      step: { questionIndex: 1 },
      phase: 'mediaWait',
    });
    expect(positionOf(at('SLIDE_SHOW', 1, { slideIndex: 2 }))).toEqual({
      step: { questionIndex: 1, slideIndex: 2 },
      phase: 'shown',
    });
    expect(positionOf(at('ANSWERING', 1))?.phase).toBe('answersOpen');
    expect(positionOf(at('REVEAL', 1))?.phase).toBe('answerShown');
    expect(positionOf(at('LEADERBOARD', 1))).toEqual({
      step: { questionIndex: 1 },
      phase: 'standings',
    });
    for (const state of ['LOBBY', 'PODIUM', 'ENDED', 'HOST_DISCONNECTED']) {
      expect(positionOf(at(state, 1))).toBeNull();
    }
  });

  it('Next and the auto pace leave a slide, a reveal, the standings; nothing else', () => {
    const leaves = (state: string) => canAdvance(at(state, 1, { slideIndex: 0 }));
    expect(['SLIDE_SHOW', 'REVEAL', 'LEADERBOARD'].map(leaves)).toEqual([true, true, true]);
    expect(
      ['LOBBY', 'MEDIA_LOADING', 'ANSWERING', 'PODIUM', 'ENDED', 'HOST_DISCONNECTED'].map(leaves),
    ).toEqual([false, false, false, false, false, false]);
  });

  it('each is left by a key of its own: a slide, its question, the standings after it', () => {
    const key = (state: string, over: Partial<GameMeta> = {}) =>
      advanceKey(positionOf(at(state, 1, over))!);
    expect(key('SLIDE_SHOW', { slideIndex: 0 })).toBe('s0');
    expect(key('SLIDE_SHOW', { slideIndex: 1 })).toBe('s1');
    expect(key('REVEAL')).toBe('1');
    expect(key('LEADERBOARD')).toBe('l1');
  });
});

describe('the phases of a step, by its type (SPECIFICATIONS-STEP-MODEL §3)', () => {
  const scored = { type: 'single_choice', basePoints: 1000, ...plays(true) };
  /** A slide (s0), a question that scores, a poll, a type from elsewhere, the last question. */
  const quiz = {
    questions: [
      scored,
      { type: 'poll', basePoints: 0, ...plays(false) },
      { type: 'from_the_future', ...plays(true) },
      scored,
    ],
    slides: [{ beforeQuestionIndex: 0 }],
  } as unknown as QuizSnapshot;

  it('with an interaction: the answers, the answer, the standings when they follow', () => {
    expect(phasesOf(quiz, { questionIndex: 0 })).toEqual([
      'answersOpen',
      'answerShown',
      'standings',
    ]);
    expect(phasesOf(quiz, { questionIndex: 1 })).toEqual(['answersOpen', 'answerShown']);
    expect(phasesOf(quiz, { questionIndex: 3 })).toEqual(['answersOpen', 'answerShown']);
  });

  it('without one, a slide: it shows', () => {
    expect(phasesOf(quiz, { questionIndex: 0, slideIndex: 0 })).toEqual(['shown']);
  });

  it('a type this version does not know is played as the question it was stored as', () => {
    expect(phasesOf(quiz, { questionIndex: 2 })).toEqual(['answersOpen', 'answerShown']);
  });

  it('what follows where the game stands, within its step', () => {
    const after = (state: string, currentIndex: number, slideIndex = -1) =>
      phaseAfter(quiz, positionOf(at(state, currentIndex, { slideIndex }))!);
    expect(after('MEDIA_LOADING', 0, 0)).toBe('shown');
    expect(after('SLIDE_SHOW', 0, 0)).toBeNull();
    expect(after('MEDIA_LOADING', 0)).toBe('answersOpen');
    expect(after('ANSWERING', 0)).toBe('answerShown');
    expect(after('REVEAL', 0)).toBe('standings');
    expect(after('LEADERBOARD', 0)).toBeNull();
    expect(after('REVEAL', 1)).toBeNull();
    expect(after('REVEAL', 3)).toBeNull();
  });
});

describe('several slides before one question', () => {
  /** Two slides before the second question (s0, s1), one closing the quiz (s2). */
  const quiz = {
    questions: [{}, {}],
    slides: [{ beforeQuestionIndex: 1 }, { beforeQuestionIndex: 1 }, { beforeQuestionIndex: 2 }],
  } as unknown as QuizSnapshot;

  it('the live step is the slide on screen, not the question it precedes', () => {
    expect(liveStepKey(at('SLIDE_SHOW', 1, { slideIndex: 1 }))).toBe('s1');
    expect(liveStepKey(at('ANSWERING', 1))).toBe('q1');
    expect(liveStepKey(at('LEADERBOARD', 1))).toBe('q1');
    expect(liveStepKey(at('LOBBY', -1))).toBe('');
    // A step still waited for is not on screen yet.
    expect(liveStepKey(at('MEDIA_LOADING', 1, { slideIndex: 1 }))).toBe('');
    expect(liveStepKey(at('MEDIA_LOADING', 1))).toBe('');
    expect(liveStepKey(at('PODIUM', 1))).toBe('');
  });

  it('each slide counts once shown, those after it not yet', () => {
    expect(playedSteps(at('SLIDE_SHOW', 1, { slideIndex: 0 }), quiz)).toEqual(['q0', 's0']);
    expect(playedSteps(at('SLIDE_SHOW', 1, { slideIndex: 1 }), quiz)).toEqual(['q0', 's0', 's1']);
    expect(playedSteps(at('ANSWERING', 1), quiz)).toEqual(['q0', 's0', 's1']);
    expect(playedSteps(at('SLIDE_SHOW', 2, { slideIndex: 2 }), quiz)).toEqual([
      'q0',
      's0',
      's1',
      'q1',
      's2',
    ]);
  });

  it('the host steps back from one slide to the other', () => {
    expect(navFor(at('SLIDE_SHOW', 1, { slideIndex: 1 }), quiz)).toEqual({
      prev: { slideIndex: 0 },
      next: null,
      review: false,
    });
  });
});

describe("the quiz's standings (#198)", () => {
  const scored = { type: 'single_choice', basePoints: 1000, ...plays(true) };
  const quiz = {
    questions: [
      scored,
      { type: 'poll', basePoints: 1000, ...plays(false) },
      { type: 'single_choice', basePoints: 0, ...plays(true) },
      scored,
    ],
    slides: [],
  } as unknown as QuizSnapshot;

  it('follow a question that scores, never the last one', () => {
    expect(standingsFollow(quiz, 0)).toBe(true);
    expect(standingsFollow(quiz, 1)).toBe(false); // nothing to grade
    expect(standingsFollow(quiz, 2)).toBe(false); // worth nothing
    expect(standingsFollow(quiz, 3)).toBe(false); // the podium follows
    expect(standingsFollow(quiz, 4)).toBe(false);
  });
});

describe('the music period auto-next leads to (SPECIFICATIONS-MEDIA §9.3)', () => {
  const scored = { type: 'single_choice', basePoints: 1000, ...plays(true) };
  const quiz = {
    questions: [scored, scored, scored],
    slides: [{ beforeQuestionIndex: 1 }, { beforeQuestionIndex: 1 }],
  } as unknown as QuizSnapshot;
  const meta = (state: string, currentIndex: number, slideIndex = -1) =>
    ({ state, currentIndex, slideIndex, totalQuestions: 3 }) as GameMeta;

  it('a reveal followed by standings stays in its period', () => {
    expect(nextMusicPeriod(meta('REVEAL', 0), quiz)).toBe('reveal');
  });
  it('the standings lead to the next step: a slide, a reading or the podium', () => {
    expect(nextMusicPeriod(meta('LEADERBOARD', 0), quiz)).toBe('slide');
    expect(nextMusicPeriod(meta('LEADERBOARD', 1), quiz)).toBe('reading');
  });
  it('the last reveal leads to the podium (no standings after the last question)', () => {
    expect(nextMusicPeriod(meta('REVEAL', 2), quiz)).toBe('podium');
  });
  it('a slide leads to the next slide of its place, else to its question', () => {
    expect(nextMusicPeriod(meta('SLIDE_SHOW', 1, 0), quiz)).toBe('slide');
    expect(nextMusicPeriod(meta('SLIDE_SHOW', 1, 1), quiz)).toBe('reading');
  });
  it('a slide closing the quiz leads to the podium', () => {
    const closing = { ...quiz, slides: [{ beforeQuestionIndex: 3 }] } as unknown as QuizSnapshot;
    expect(nextMusicPeriod(meta('REVEAL', 2), closing)).toBe('slide');
    expect(nextMusicPeriod(meta('SLIDE_SHOW', 3, 0), closing)).toBe('podium');
  });

  it('says nothing elsewhere', () => {
    expect(nextMusicPeriod(meta('ANSWERING', 0), quiz)).toBe('');
  });
});
