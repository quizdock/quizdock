/** A quiz of a selection played alone, as its pages show it. */
export interface RunQuiz {
  id: string;
  title: string;
  coverMediaId: string | null;
  language: string;
  questionCount: number;
  durationS?: number;
}

/**
 * A selection played alone (SPECIFICATIONS-SOLO §1.2): each quiz is a solo game of its own, and the
 * device goes from one to the next and adds the scores up. Kept for the tab's visit, to outlive
 * a reload; the server knows nothing of it.
 */
export interface SoloRun {
  selectionId: string;
  name: string;
  quizzes: RunQuiz[];
  /** The scores of the quizzes over, in order: as many as the place of the one being played. */
  scores: number[];
  /** The score of the quiz being played, once over: its room is gone, the page may be read again. */
  last?: number;
  /** The game being played: the run is its page's alone. */
  pin: string;
}

const KEY = 'quizdock.solo-run';

export function saveRun(run: SoloRun): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    // Storage blocked: the quiz ends as one played by itself.
  }
}

/** The run the game `pin` belongs to; null for a quiz played by itself. */
export function runOf(pin: string): SoloRun | null {
  try {
    const run = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as SoloRun | null;
    return run?.pin === pin && run.scores.length < run.quizzes.length ? run : null;
  } catch {
    return null;
  }
}
