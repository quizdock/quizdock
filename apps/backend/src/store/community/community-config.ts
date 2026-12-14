import { SETTINGS } from '@quiz-dock/contracts';
import { settings } from '../../admin/settings/settings.service';

export function communityRegistries(): string[] {
  return settings.get(SETTINGS.QUIZ_STORE_URL).slice(0, 5);
}
/** The operator's own forges, readable on their private network (`QUIZ_STORE_PRIVATE_HOSTS`). */
export function communityPrivateHosts(): Set<string> {
  return new Set(settings.get(SETTINGS.QUIZ_STORE_PRIVATE_HOSTS));
}
export function communityHosts(registries = communityRegistries()): Set<string> {
  const hosts = new Set([...settings.get(SETTINGS.QUIZ_STORE_HOSTS), ...communityPrivateHosts()]);
  for (const registry of registries) {
    try {
      hosts.add(new URL(registry).hostname.toLowerCase());
    } catch {
      /* Invalid registry is reported when listed. */
    }
  }
  return hosts;
}
