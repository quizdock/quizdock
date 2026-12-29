import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCommunityControllerInstallSelection } from '../api/generated/community-store/community-store';
import type { InstalledSelectionDto } from '../api/generated/model';
import { getSelectionsControllerListQueryKey } from '../api/generated/selections/selections';
import {
  getStoreControllerInstalledSelectionsQueryKey,
  useStoreControllerInstalledSelections,
} from '../api/generated/store/store';
import { useRole } from '../auth/use-role';
import type { StoreSelection } from './store-selections';
import { useAfterInstall, useCopyQuiz, useInstalled } from './store-install';

/** What the host has of the store's selections already. */
export function useInstalledSelections(): (source: string) => InstalledSelectionDto | undefined {
  const { isHost } = useRole();
  const { data } = useStoreControllerInstalledSelections({ query: { enabled: isHost } });
  const selections = isHost && data?.status === 200 ? data.data : [];
  return (source) => selections.find((selection) => selection.source === source);
}

/** Which quiz of a selection is being installed, of how many. */
export interface InstallProgress {
  key: string;
  at: number;
  of: number;
}

/**
 * Installs a selection of the store: the quizzes the host lacks, one after the other, then the
 * selection. A quiz that cannot be installed is left out, and named in what `run` gives back;
 * stopped halfway, those already there stay, and installing again goes on from them.
 */
export function useInstallSelection() {
  const client = useQueryClient();
  const installed = useInstalled();
  const copy = useCopyQuiz();
  const afterInstall = useAfterInstall();
  const install = useCommunityControllerInstallSelection();
  const [progress, setProgress] = useState<InstallProgress | null>(null);

  const run = async (
    selection: StoreSelection,
    another = false,
  ): Promise<{ missing: string[] }> => {
    const lacking = selection.quizzes.flatMap(({ source, item }) =>
      item && !installed(source) ? [item] : [],
    );
    try {
      for (const [i, item] of lacking.entries()) {
        setProgress({ key: selection.key, at: i + 1, of: lacking.length });
        // One that fails does not hold the others back: the answer names it.
        await copy(item, false).catch(() => undefined);
      }
      setProgress({ key: selection.key, at: lacking.length, of: lacking.length });
      const { data } = await install.mutateAsync({ key: selection.entry.key, data: { another } });
      return { missing: data.missing };
    } finally {
      await Promise.all([
        afterInstall(),
        client.invalidateQueries({ queryKey: getStoreControllerInstalledSelectionsQueryKey() }),
        client.invalidateQueries({ queryKey: getSelectionsControllerListQueryKey() }),
      ]);
      setProgress(null);
    }
  };
  return { run, progress };
}
