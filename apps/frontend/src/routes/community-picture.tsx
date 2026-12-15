import { useEffect, useState } from 'react';
import { getAuthHeaders } from '../api/http';

/** Shown for a quiz without a picture of its own, or whose picture cannot be read. */
const DEFAULT_PICTURE = '/icons/quizdock.png';

/**
 * A quiz's picture on its card, cropped to the frame. It is read through this
 * instance, with the host's own headers (an img src cannot add them), so the
 * browser never contacts the store; the default stands in until it arrives.
 */
export function CommunityPicture({ entryKey }: { entryKey: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!entryKey) return;
    const abort = new AbortController();
    let created: string | null = null;
    fetch(`/api/v1/community-store/${entryKey}/picture`, {
      headers: getAuthHeaders(),
      credentials: 'same-origin',
      signal: abort.signal,
    })
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (!blob || abort.signal.aborted) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      })
      .catch(() => {
        /* The default picture stays. */
      });
    return () => {
      abort.abort();
      if (created) URL.revokeObjectURL(created);
      setUrl(null);
    };
  }, [entryKey]);
  return (
    <span className="bg-muted flex aspect-video items-center justify-center overflow-hidden">
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <img src={DEFAULT_PICTURE} alt="" className="size-16 rounded-xl opacity-80" />
      )}
    </span>
  );
}
