import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeWebp } from './media-convert';
import { framed, storePicture } from './store-picture-file';

vi.mock('./media-convert', () => ({ encodeWebp: vi.fn() }));

describe('A picture made for the store', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the part its frame shows, reduced and never enlarged', () => {
    expect(framed({ width: 2560, height: 1440 })).toEqual({
      ...{ x: 0, y: 0, w: 2560, h: 1440 },
      ...{ width: 1280, height: 720 },
    });
    // An upright one keeps its middle, a wide one its own.
    expect(framed({ width: 1000, height: 2000 })).toMatchObject({ x: 0, y: 719, w: 1000, h: 563 });
    expect(framed({ width: 2000, height: 720 })).toMatchObject({ x: 360, y: 0, w: 1280, h: 720 });
    expect(framed({ width: 320, height: 180 })).toMatchObject({ width: 320, height: 180 });
  });

  it('is made smaller until the store takes it', async () => {
    const bitmap = { width: 1280, height: 720, close: vi.fn() };
    vi.stubGlobal('fetch', async () => new Response(new Blob(['x'])));
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    const encode = vi.mocked(encodeWebp);
    encode
      .mockResolvedValueOnce(new Blob([new Uint8Array(600 * 1024)]))
      .mockResolvedValueOnce(new Blob([new Uint8Array(400 * 1024)]));
    expect((await storePicture('/media/1')).size).toBe(400 * 1024);
    expect(encode.mock.calls.map(([, w, h]) => [w, h])).toEqual([
      [1280, 720],
      [960, 540],
    ]);
  });

  it('one that cannot be read is said to be', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await expect(storePicture('/media/1')).rejects.toMatchObject({ code: 'media.cannot_read' });
  });
});
