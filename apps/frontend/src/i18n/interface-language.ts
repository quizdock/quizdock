import i18next from 'i18next';
import { useEffect, useSyncExternalStore } from 'react';

/** The OUST edition keeps every interface and audience screen in English. */
export async function setInterfaceLanguage(_tag: string | null): Promise<void> {
  void _tag;
  if (i18next.language !== 'en') await i18next.changeLanguage('en');
  if (typeof document !== 'undefined') {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  }
}

let audienceTag: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const tell = (tag: string | null) => {
  audienceTag = tag;
  listeners.forEach((listener) => listener());
};

/** Kept as a compatibility hook for existing game screens; room language is ignored. */
export function useAudienceLanguage(tag: string | null | undefined, _overridable = false): void {
  void _overridable;
  useEffect(() => {
    tell(tag ?? null);
    return () => tell(null);
  }, [tag]);
}

/** Every route is forced to English, irrespective of account or room preferences. */
export function useInterfaceLanguage(_personal: string | null): void {
  void _personal;
  useSyncExternalStore(subscribe, () => audienceTag);
  useEffect(() => {
    void setInterfaceLanguage(null);
  }, []);
}
