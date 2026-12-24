import { interactions } from '../steps/interactions';
import { type StepTypeDescriptor, stepTypes } from '../steps/step-types';
import { choice } from './choice';
import { match } from './match';
import { order } from './order';
import { textEntry } from './text-entry';

/** A page of information: no answer, so no interaction. */
const SLIDE: Omit<StepTypeDescriptor, 'id'> = {
  name: 'slide',
  step: 'slide',
  interaction: null,
  graded: false,
  scorings: [],
  defaults: { timeLimitS: 0 },
};

// QuizDock's own, by the registries an extension's go through.
for (const { interaction, types } of [choice, order, match, textEntry]) {
  interactions.register({ ...interaction, id: `quizdock.${interaction.name}` });
  for (const type of types) {
    stepTypes.register({
      ...type,
      id: `quizdock.${type.name}`,
      step: 'question',
      interaction: interaction.name,
    });
  }
}
stepTypes.register({ ...SLIDE, id: `quizdock.${SLIDE.name}` });
