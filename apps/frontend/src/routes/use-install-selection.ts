import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getCommunityControllerCopiesQueryKey,
  useCommunityControllerInstallSelection,
  useCommunityControllerUpdateSelection,
} from '../api/generated/community-store/community-store';
import { getSelectionsControllerListQueryKey } from '../api/generated/selections/selections';
import {
  getStoreControllerInstalledSelectionsQueryKey,
  useStoreControllerUpdate,
} from '../api/generated/store/store';
import type { SelectionStanding } from './selection-standing';
import { useAfterInstall, useCopyQuiz } from './store-install';

/** Which quiz of a selection is being installed or updated, of how many. */
export interface InstallProgress {
  key: string;
  at: number;
  of: number;
  updating: boolean;
}

/**
 * Installs a selection of the store, or updates the one installed: its quizzes one after the
 * other, then the selection. A quiz that cannot be installed is left out, one that cannot be
 * updated stays as it was, and `run` says how many; stopped halfway, what is done stays, and
 * asking again goes on from there. `another` makes one beside the one installed.
 */
export function useInstallSelection() {
  const client = useQueryClient();
  const copy = useCopyQuiz();
  const renew = useStoreControllerUpdate();
  const afterInstall = useAfterInstall();
  const install = useCommunityControllerInstallSelection();
  const update = useCommunityControllerUpdateSelection();
  const [progress, setProgress] = useState<InstallProgress | null>(null);

  const run = async (
    { selection, installed, lines, newer }: SelectionStanding,
    another = false,
  ): Promise<{ missing: number; notUpdated: number }> => {
    const { key } = selection.entry;
    const updating = installed !== undefined && newer;
    const steps = lines.filter(
      ({ state }) => state === 'toInstall' || (updating && state === 'newVersion'),
    );
    const at = (n: number) =>
      setProgress({ key: selection.key, at: n, of: steps.length, updating });
    let notUpdated = 0;
    try {
      for (const [i, { item, state, quizId }] of steps.entries()) {
        at(i + 1);
        // One that fails does not hold the others back.
        if (state === 'toInstall') await copy(item!, false).catch(() => undefined);
        else await renew.mutateAsync({ quizId: quizId! }).catch(() => (notUpdated += 1));
      }
      at(steps.length);
      const { data } =
        installed && !another
          ? await update.mutateAsync({ key })
          : await install.mutateAsync({ key, data: { another } });
      return { missing: data.missing.length, notUpdated };
    } finally {
      await Promise.all([
        afterInstall(),
        client.invalidateQueries({ queryKey: getStoreControllerInstalledSelectionsQueryKey() }),
        client.invalidateQueries({ queryKey: getCommunityControllerCopiesQueryKey(key) }),
        client.invalidateQueries({ queryKey: getSelectionsControllerListQueryKey() }),
      ]);
      setProgress(null);
    }
  };
  return { run, progress };
}
