import { choice } from './choice';
import type { ServerInteraction } from './interaction';
import { match } from './match';
import { order } from './order';
import { textEntry } from './text-entry';

const registered = new Map<string, ServerInteraction>();

/** Adds what the server knows of an interaction; one already taken is refused. */
export function registerServerInteraction(interaction: ServerInteraction): void {
  if (registered.has(interaction.name)) {
    throw new Error(`interaction: "${interaction.name}" is already registered`);
  }
  registered.set(interaction.name, interaction);
}

[choice, order, match, textEntry].forEach(registerServerInteraction);

/** What the server knows of an interaction, by its name; undefined for one it was not told of. */
export const serverInteraction = (name: string | null): ServerInteraction | undefined =>
  registered.get(name ?? '');

/** Every interaction the server knows, in the order they were registered. */
export const serverInteractions = (): ServerInteraction[] => [...registered.values()];
