import type { InteractionDescriptor } from '../steps/interactions';
import type { StepTypeDescriptor } from '../steps/step-types';

/** One of QuizDock's interactions, with the types of question answered by it. */
export interface BuiltIn {
  interaction: Omit<InteractionDescriptor, 'id'>;
  types: Omit<StepTypeDescriptor, 'id' | 'step' | 'interaction'>[];
}
