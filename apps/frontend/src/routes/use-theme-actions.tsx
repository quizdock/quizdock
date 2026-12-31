import { type BuiltinTheme, THEME_NAME_MAX } from '@quiz-dock/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MenuEntry } from '@/components/more-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { downloadFile } from '../api/download';
import type { ThemeDto, ThemeListDtoDefaultTheme } from '../api/generated/model';
import {
  getThemesControllerListQueryKey,
  useThemesControllerDuplicate,
  useThemesControllerList,
  useThemesControllerRemove,
  useThemesControllerSetDefault,
} from '../api/generated/themes/themes';
import { useRole } from '../auth/use-role';
import { useNewTheme } from './use-new-theme';

/**
 * What can be done with a theme, from the list as from its own page: one of one's own started from
 * it, its file, the default for every quiz (a manager), its end. `dialog` asks before that last one.
 */
export function useThemeActions(onError: (err: unknown) => void) {
  const { t } = useTranslation('themes');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const onItsPage = useRouterState({ select: (s) => s.location.pathname !== '/themes' });
  const { isManager } = useRole();
  const { data } = useThemesControllerList();
  const { start, busy: creating } = useNewTheme(onError);
  const duplicate = useThemesControllerDuplicate();
  const setDefault = useThemesControllerSetDefault();
  const remove = useThemesControllerRemove();
  const [toDelete, setToDelete] = useState<ThemeDto | null>(null);

  const defaultTheme: ThemeListDtoDefaultTheme = data?.data.defaultTheme ?? { builtin: 'classic' };
  const isDefault = (theme: ThemeDto | BuiltinTheme) =>
    // The list says it for all: a theme read by itself does not see another take its place.
    typeof theme === 'string'
      ? defaultTheme.builtin === theme
      : data
        ? defaultTheme.id === theme.id
        : theme.isDefault;
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getThemesControllerListQueryKey() });

  const customize = (theme: ThemeDto | BuiltinTheme) =>
    typeof theme === 'string'
      ? start(theme)
      : duplicate.mutate(
          {
            id: theme.id,
            data: { name: t('copyName', { name: theme.name }).slice(0, THEME_NAME_MAX) },
          },
          {
            onSuccess: (res) => {
              void refresh();
              void navigate({ to: '/themes/$themeId', params: { themeId: res.data.id } });
            },
            onError,
          },
        );
  const exportFile = (theme: ThemeDto) =>
    void downloadFile(`/api/v1/themes/${theme.id}/export`, 'theme.quizdock-theme.zip').catch(
      onError,
    );
  const makeDefault = (theme: ThemeDto | BuiltinTheme): MenuEntry | false =>
    isManager &&
    !isDefault(theme) && {
      label: t('makeDefault'),
      icon: Star,
      onClick: () =>
        setDefault.mutate(
          { data: typeof theme === 'string' ? { builtin: theme } : { id: theme.id } },
          { onSuccess: () => void refresh(), onError },
        ),
    };
  const end = (theme: ThemeDto): MenuEntry | false =>
    theme.canEdit && {
      label: t('delete'),
      icon: Trash2,
      destructive: true,
      // Refused by the server too; greyed here with its reason (UI system §1.1).
      reason: isDefault(theme)
        ? t('cannotDelete.default')
        : theme.quizCount
          ? t('cannotDelete.used', { count: theme.quizCount })
          : null,
      onClick: () => setToDelete(theme),
    };

  const dialog = (
    <ConfirmDialog
      open={!!toDelete}
      title={t('deleteTitle')}
      description={t('deleteText', { name: toDelete?.name ?? '' })}
      confirmLabel={t('delete')}
      destructive
      onCancel={() => setToDelete(null)}
      onConfirm={() =>
        toDelete &&
        remove.mutate(
          { id: toDelete.id },
          {
            onSuccess: () => {
              setToDelete(null);
              void refresh();
              if (onItsPage) void navigate({ to: '/themes' });
            },
            onError: (err) => {
              setToDelete(null);
              onError(err);
            },
          },
        )
      }
    />
  );
  return {
    isDefault,
    customize,
    customizing: creating || duplicate.isPending,
    exportFile,
    makeDefault,
    end,
    dialog,
  };
}
