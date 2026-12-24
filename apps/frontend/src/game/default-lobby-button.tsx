import type { LobbyPreferences } from '@quiz-dock/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMeControllerGetPreferencesQueryKey,
  useMeControllerGetPreferences,
  useMeControllerUpdatePreferences,
} from '@/api/generated/me/me';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox-field';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { languageName } from '../i18n/languages';

/** The lobby settings a host can keep, in the order they are read. */
const LOBBY_SETTINGS = [
  'defaultPresence',
  'pickOwnName',
  'audienceLanguage',
  'motion',
] as const satisfies ReadonlyArray<keyof LobbyPreferences>;

/** Each setting given, by its name and its value in plain words. */
function useLobbySettingLines(settings: LobbyPreferences) {
  const { t, i18n } = useTranslation('live');
  const said = (key: (typeof LOBBY_SETTINGS)[number]): string => {
    switch (key) {
      case 'defaultPresence':
        return t(
          settings.defaultPresence === 'remote' ? 'player.presenceRemote' : 'player.presenceRoom',
        );
      case 'pickOwnName':
        return t(
          settings.pickOwnName ? 'control.lobbyDefaults.ownName' : 'control.lobbyDefaults.account',
        );
      case 'audienceLanguage':
        return settings.audienceLanguage
          ? languageName(settings.audienceLanguage, i18n.language)
          : t('control.audienceLanguageQuiz');
      case 'motion':
        return t(settings.motion ? 'control.lobbyDefaults.on' : 'control.lobbyDefaults.off');
    }
  };
  const names = {
    defaultPresence: t('control.defaultPresence'),
    pickOwnName: t('control.lobbyDefaults.names'),
    audienceLanguage: t('control.audienceLanguageLabel'),
    motion: t('control.motion'),
  };
  return LOBBY_SETTINGS.filter((key) => settings[key] !== undefined).map((key) => ({
    key,
    name: names[key],
    value: said(key),
  }));
}

type Key = (typeof LOBBY_SETTINGS)[number];

/**
 * What the host's next lobbies open with (`user.preferences.lobby`), chosen in a dialog
 * among this lobby's settings, each with its value: a change made for one session never
 * slips into the next. The profile shows and changes each one.
 */
export function DefaultLobbyButton({ current }: { current: LobbyPreferences }) {
  const { t } = useTranslation('live');
  const { data } = useMeControllerGetPreferences({ query: { retry: false } });
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!data}
        onClick={() => setOpen(true)}
      >
        <Bookmark className="size-4" />
        {t('control.lobbyDefaults.open')}
      </Button>
      {/* Made at each opening: it starts from what is kept then. */}
      {open ? (
        <DefaultsDialog current={current} kept={data?.data.lobby} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function DefaultsDialog({
  current,
  kept,
  onClose,
}: {
  current: LobbyPreferences;
  kept: LobbyPreferences | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation('live');
  const queryClient = useQueryClient();
  const update = useMeControllerUpdatePreferences();
  const lines = useLobbySettingLines(current);
  // Nothing kept yet: every setting is proposed.
  const [ticked, setTicked] = useState<ReadonlySet<Key>>(
    () => new Set(LOBBY_SETTINGS.filter((key) => !kept || kept[key] !== undefined)),
  );
  const tick = (key: Key, on: boolean) =>
    setTicked((before) => new Set(on ? [...before, key] : [...before].filter((k) => k !== key)));
  const save = () => {
    // A setting this lobby does not offer (the names, without accounts) stays as it was kept.
    const next: LobbyPreferences = { ...kept };
    for (const { key } of lines) {
      if (ticked.has(key)) Object.assign(next, { [key]: current[key] });
      else delete next[key];
    }
    update.mutate(
      { data: { lobby: Object.keys(next).length ? next : null } },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries({
            queryKey: getMeControllerGetPreferencesQueryKey(),
          });
          onClose();
        },
      },
    );
  };
  return (
    <ConfirmDialog
      open
      title={t('control.lobbyDefaults.title')}
      description={t('control.lobbyDefaults.description')}
      confirmLabel={t('control.lobbyDefaults.save')}
      confirmDisabled={update.isPending}
      onConfirm={save}
      onCancel={onClose}
    >
      <div className="flex flex-col gap-3">
        {lines.map(({ key, name, value }) => (
          <CheckboxField
            key={key}
            checked={ticked.has(key)}
            onChange={(on) => tick(key, on)}
            label={name}
            hint={value}
          />
        ))}
      </div>
      <p className="text-muted-foreground text-xs">{t('control.lobbyDefaults.notKept')}</p>
      {update.isError ? (
        <p role="alert" className="text-destructive text-sm">
          {t('control.lobbyDefaults.failed')}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
