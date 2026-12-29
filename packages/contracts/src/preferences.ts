import { z } from 'zod';
import { LANGUAGE_RE } from './quiz-terms';

/**
 * How participants get into a live game (#57): with an account of the identity
 * provider, or with the PIN and a nickname alone.
 */
export const PARTICIPANT_ACCESS = ['account', 'open'] as const;
export type ParticipantAccess = (typeof PARTICIPANT_ACCESS)[number];

/**
 * How the builder shows a step's media (SPECIFICATIONS-QUESTION-TIMELINE §4): on its
 * timeline, or as a list of its elements, the accessible view.
 */
export const STEP_VIEWS = ['timeline', 'list'] as const;
export type StepView = (typeof STEP_VIEWS)[number];

/**
 * Where a participant plays: facing the projection, or away from it — the whole
 * question, its video and its sound, then come to their own device.
 */
export const PLAYER_PRESENCES = ['room', 'remote'] as const;
export type PlayerPresence = (typeof PLAYER_PRESENCES)[number];

/**
 * The lobby settings a host keeps for their next ones (`user.preferences.lobby`),
 * saved together from a lobby. Neither what a session records of the participants
 * nor what belongs to one moment (the lock, the home page's list) is ever kept.
 */
export const lobbyPreferencesSchema = z.object({
  /** The presence ticked ahead on the join form. */
  defaultPresence: z.enum(PLAYER_PRESENCES).optional(),
  /** Participants pick the name shown (RG-15); read only where they have an account. */
  pickOwnName: z.boolean().optional(),
  /** The language of the audience's screens (#209); '' = each quiz's. */
  audienceLanguage: z
    .string()
    .regex(new RegExp(`^$|${LANGUAGE_RE.source}`))
    .max(10)
    .optional(),
  /** Whether the screens move between steps. */
  motion: z.boolean().optional(),
});
export type LobbyPreferences = z.infer<typeof lobbyPreferencesSchema>;

/**
 * What an account remembers wherever it signs in (`user.preferences`). Only the
 * choices that follow the person live here; the layout of one screen (a folded
 * sidebar, a grid view) stays in that browser. Every key is optional: absent
 * means the application's default.
 */
export const userPreferencesSchema = z.object({
  /**
   * The participant access a launch uses without asking (#57), set by the dialog's
   * "remember" box or the profile page; absent = ask at each launch.
   */
  participantAccess: z.enum(PARTICIPANT_ACCESS).optional(),
  /**
   * The interface language of the host's own screens (#209), a BCP 47 tag; absent =
   * the instance's. Kept in `user.locale`, not with the other keys.
   */
  language: z.string().regex(LANGUAGE_RE).max(10).optional(),
  /** How the builder shows a step's media; absent = the timeline. */
  stepView: z.enum(STEP_VIEWS).optional(),
  /**
   * The release whose news the account has read and closed (`0.21.0`); the card
   * comes back with the next one. Absent = never closed.
   */
  whatsNewSeen: z.string().max(40).optional(),
  /** The host's collection for the community store (their repository's page); absent = none yet. */
  storeCollection: z
    .url({ protocol: /^https?$/ })
    .max(300)
    .optional(),
  /** What the host's next lobbies open with; absent = the application's defaults. */
  lobby: lobbyPreferencesSchema.optional(),
});
export type UserPreferences = z.infer<typeof userPreferencesSchema>;

/**
 * Reads stored preferences key by key: a value that no longer validates (a key
 * renamed, an option withdrawn) falls back to its default instead of losing the
 * others, and unknown keys are dropped.
 */
export function readPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const stored = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(userPreferencesSchema.shape)) {
    if (stored[key] === undefined) continue;
    const parsed = schema.safeParse(stored[key]);
    if (parsed.success && parsed.data !== undefined) out[key] = parsed.data;
  }
  return out as UserPreferences;
}
