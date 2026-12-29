import { useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import {
  getCommunityControllerListQueryKey,
  useCommunityControllerLike,
  useCommunityControllerWithdrawLike,
} from '../api/generated/community-store/community-store';
import type { CommunityLikesDto } from '../api/generated/model';
import { apiErrorText } from '../api/http';
import { getDemo } from '../config';

/**
 * A community quiz's heart: its likes from the first one on, never a zero, and one's own in a
 * click, taken back in another. It shows at once, and goes back if the store's counter does not
 * take it. On a demo, whose account is everyone's, the number alone.
 */
export function LikeButton({ entryKey, likes }: { entryKey: string; likes: CommunityLikesDto }) {
  const { t } = useTranslation('store');
  const client = useQueryClient();
  const like = useCommunityControllerLike();
  const withdraw = useCommunityControllerWithdrawLike();
  // What was just clicked, ahead of the list's own answer.
  const [ahead, setAhead] = useState<CommunityLikesDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { count, mine } = ahead ?? likes;
  const said = count > 0 ? t('likeCount', { count }) : null;

  if (getDemo()) {
    return said ? (
      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm" title={said}>
        <Heart aria-hidden className="size-4" />
        <span aria-label={said}>{count}</span>
      </span>
    ) : null;
  }

  const toggle = async () => {
    setError(null);
    setAhead({ count: count + (mine ? -1 : 1), mine: !mine });
    try {
      const { data } = await (mine ? withdraw : like).mutateAsync({ key: entryKey });
      setAhead(data);
      await client.invalidateQueries({ queryKey: getCommunityControllerListQueryKey() });
    } catch (e) {
      setAhead(null);
      setError(apiErrorText(e, t('likeFailed')));
    }
  };
  const label = t(mine ? 'unlike' : 'like');
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <button
        type="button"
        aria-pressed={mine}
        aria-label={said ? `${label}, ${said}` : label}
        title={label}
        disabled={like.isPending || withdraw.isPending}
        onClick={() => void toggle()}
        className={cn(
          'hover:bg-accent focus-visible:ring-ring inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:outline-none',
          !mine && 'text-muted-foreground',
        )}
      >
        <Heart
          aria-hidden
          className={cn(
            'size-4 motion-safe:transition-transform',
            mine && 'fill-like text-like motion-safe:scale-110',
          )}
        />
        {count > 0 ? count : null}
      </button>
      {error ? (
        <span role="alert" className="text-destructive text-xs">
          {error}
        </span>
      ) : null}
    </span>
  );
}
