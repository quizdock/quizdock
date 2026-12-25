import type { QtiRuntime } from '@quiz-dock/contracts';
import { qflowlearnRuntime } from './qflowlearn-runtime';

/**
 * The QTI engine QuizDock grades with (SPECIFICATIONS-ANSWER-MODEL §2). Replacing the
 * library is replacing this line and the file behind it; nothing else knows which it is.
 */
export const qtiRuntime: QtiRuntime = qflowlearnRuntime;
