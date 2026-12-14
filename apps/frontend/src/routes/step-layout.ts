import { createContext, useContext } from 'react';

/*
 * Kept apart from the frame (step-form.tsx): a hot reload of the frame left its readers
 * with another context, and the default (one column) in the middle of the columns.
 */

/**
 * How a step's form is laid out. From `xl`, in columns: the preview and the timeline held
 * in sight in the middle, beside them a card with two tabs, the step's fields and the
 * element picked's. Below, one column: the preview, the timeline and its drawer, the fields.
 */
interface StepLayout {
  columns: boolean;
  /** Where an element's drawer goes, in columns. */
  drawer: HTMLElement | null;
  /** Room enough (`3xl`): the fields' folds start open. */
  roomy: boolean;
  /** Brings the Element tab forward, in columns. */
  showElement: () => void;
  /** Where the timeline's Add goes, in columns: the preview's head, on the right. */
  tools: HTMLElement | null;
  /** The preview's head gives that place. */
  setTools: (el: HTMLElement | null) => void;
}

export const StepLayoutContext = createContext<StepLayout>({
  columns: false,
  drawer: null,
  roomy: false,
  showElement: () => undefined,
  tools: null,
  setTools: () => undefined,
});

export const useStepLayout = () => useContext(StepLayoutContext);

/** The width from which a step's form is laid out in columns (Tailwind's `xl`). */
export const STEP_COLUMNS_QUERY = '(min-width: 80rem)';

/** The width from which there is room to keep everything open (Tailwind's `3xl`). */
export const ROOMY_QUERY = '(min-width: 120rem)';
