import { SETTINGS } from '@quiz-dock/contracts';
import { isDemoMode } from '../demo/demo.config';
import { settings } from '../admin/settings/settings.service';

/** The socket.io room of the home pages watching the list, told when it changes. */
export const LISTING_WATCHERS = 'lobby-listing';

/**
 * Whether the home page lists the open lobbies (`LOBBY_LISTING=listed`): a lobby
 * opened while it is so is listed, until its host takes it off. Back to
 * `unlisted`, the list empties at once.
 */
export function listsLobbies(): boolean {
  return settings.get(SETTINGS.LOBBY_LISTING) === 'listed';
}

/**
 * Whether the home page lists the quizzes their hosts offer to play alone
 * (`SOLO_LISTING=listed`, SPECIFICATIONS-SOLO). Back to `unlisted`, the list
 * empties and a visitor can start none. A public demo always does: its visitors come
 * alone, and find a game to play at once.
 */
export function listsSoloQuizzes(): boolean {
  return isDemoMode() || settings.get(SETTINGS.SOLO_LISTING) === 'listed';
}
