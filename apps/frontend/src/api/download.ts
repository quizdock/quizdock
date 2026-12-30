import { ApiError, getAuthHeaders } from './http';

/**
 * Downloads an authenticated binary endpoint (the generated client only speaks
 * JSON): fetch with the auth headers, then hand the blob to the browser under
 * the server's filename. A plain `<a href>` would not carry the headers.
 */
export async function downloadFile(
  url: string,
  fallbackName: string,
  /** A POST with a JSON body, or a form, when the download needs parameters. */
  body?: unknown,
): Promise<{ name: string; size: number }> {
  const res = await fetch(
    url,
    body === undefined
      ? { headers: getAuthHeaders() }
      : body instanceof FormData
        ? { method: 'POST', headers: getAuthHeaders(), body }
        : {
            method: 'POST',
            headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
  );
  if (!res.ok) {
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, data);
  }
  const match = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '');
  const blob = await res.blob();
  const name = match?.[1] ?? fallbackName;
  saveBlob(blob, name);
  return { name, size: blob.size };
}

/** Hands a blob to the browser as a file to save. */
export function saveBlob(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

/**
 * A file an operation handed over as base64 (a quiz bundle), saved as a blob —
 * not as a `data:` URL, which holds the whole file a second time as text.
 */
export function saveBase64(base64: string, filename: string, type = 'application/zip'): void {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  saveBlob(new Blob([bytes], { type }), filename);
}
