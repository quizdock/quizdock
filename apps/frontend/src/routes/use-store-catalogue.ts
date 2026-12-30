import { useMemo } from 'react';
import { useCommunityControllerList } from '../api/generated/community-store/community-store';
import {
  useStoreControllerInstalledSelections,
  useStoreControllerList,
  useStoreControllerListSelections,
} from '../api/generated/store/store';
import { useRole } from '../auth/use-role';
import { hasCommunityStore } from '../config';
import { catalogueOf } from './store-catalogue';
import { selectionsOf } from './store-selections';

/** What the store holds: this server's quizzes and, when it reads one, the community store's and its selections. */
export function useStoreCatalogue() {
  const { isHost, isManager } = useRole();
  const community = hasCommunityStore() && isHost;
  const list = useStoreControllerList();
  const remote = useCommunityControllerList({ query: { enabled: community } });
  // Asked for along with the list: once it shows, its pictures would hold this back.
  useStoreControllerInstalledSelections({ query: { enabled: isHost } });
  const here = useStoreControllerListSelections({ query: { enabled: isHost || isManager } });
  const localSelections = here.data?.status === 200 ? here.data.data : undefined;
  const local = list.data?.data;
  const store = community ? remote.data?.data : undefined;
  const items = useMemo(() => catalogueOf(local ?? [], store?.entries ?? []), [local, store]);
  const selections = useMemo(
    () => selectionsOf(store?.selections ?? [], items, localSelections),
    [store, items, localSelections],
  );
  return {
    community,
    items,
    selections,
    loading:
      list.isPending ||
      (community && remote.isPending) ||
      ((isHost || isManager) && here.isPending),
    /** This server's own list could not be read. */
    error: list.error,
    communityError: remote.error,
    unavailable: (store?.unavailable.length ?? 0) > 0,
  };
}
