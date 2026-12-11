import type { RedisService } from '../redis/redis.service';
import {
  MEDIA_SWEEP_LAST,
  MEDIA_SWEEP_LOCK,
  MEDIA_SWEEP_RUNNING,
  MediaJanitor,
} from './media-janitor.service';
import type { MediaService } from './media.service';

describe('MediaJanitor', () => {
  const media = {
    adoptLegacyFiles: jest.fn(async () => ({ adopted: 1, failed: 0 })),
    fillDimensions: jest.fn(async () => 0),
    autoCleanup: jest.fn(async () => true),
    unusedMedia: jest.fn(async () => ['a', 'b']),
    deleteUnused: jest.fn(async (ids: string[]) => ids),
    sweepUnusedBlobs: jest.fn(async () => 4),
    purgeStrayFiles: jest.fn(async () => 3),
    newerData: jest.fn(async () => [] as string[]),
  };
  const redis = {
    set: jest.fn(async () => 'OK' as string | null),
    del: jest.fn(async () => 1),
    get: jest.fn(async () => null as string | null),
  };
  const janitor = new MediaJanitor(
    media as unknown as MediaService,
    redis as unknown as RedisService,
  );
  const swept = { adopted: 1, media: 2, blobs: 4, files: 3, deleted: ['a', 'b'] };

  beforeEach(() => jest.clearAllMocks());

  it('automatic clean-up on: adopts, sweeps unused media, blobs and stray files, under the lock', async () => {
    await expect(janitor.run()).resolves.toEqual(swept);
    expect(redis.set).toHaveBeenCalledWith(MEDIA_SWEEP_LOCK, '1', 'PX', expect.any(Number), 'NX');
    expect(media.deleteUnused).toHaveBeenCalledWith(['a', 'b']);
    expect(media.sweepUnusedBlobs).toHaveBeenCalled();
    expect(media.purgeStrayFiles).toHaveBeenCalled();
    expect(redis.set).toHaveBeenCalledWith(
      MEDIA_SWEEP_LAST,
      expect.stringContaining('"by":"auto"'),
    );
  });

  it('automatic clean-up off (the default): the hourly pass adopts and deletes nothing', async () => {
    media.autoCleanup.mockResolvedValueOnce(false);
    await expect(janitor.run()).resolves.toEqual({
      ...swept,
      media: 0,
      blobs: 0,
      files: 0,
      deleted: [],
    });
    expect(media.adoptLegacyFiles).toHaveBeenCalled();
    expect(media.unusedMedia).not.toHaveBeenCalled();
    expect(media.deleteUnused).not.toHaveBeenCalled();
    expect(media.sweepUnusedBlobs).not.toHaveBeenCalled();
    expect(media.purgeStrayFiles).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalledWith(MEDIA_SWEEP_LAST, expect.anything());
    expect(redis.del).toHaveBeenCalledWith(MEDIA_SWEEP_RUNNING);
  });

  it('deletes what the administrator ticked, and the files on disk only if asked', async () => {
    await expect(janitor.review({ media: ['a'], files: false })).resolves.toEqual({
      adopted: 0,
      media: 1,
      blobs: 0,
      files: 0,
      deleted: ['a'],
    });
    expect(media.autoCleanup).not.toHaveBeenCalled();
    expect(media.unusedMedia).not.toHaveBeenCalled();
    expect(media.deleteUnused).toHaveBeenCalledWith(['a']);
    expect(media.purgeStrayFiles).not.toHaveBeenCalled();
    expect(redis.set).toHaveBeenCalledWith(
      MEDIA_SWEEP_LAST,
      expect.stringContaining('"by":"admin"'),
    );
    await janitor.review({ media: [], files: true });
    expect(media.sweepUnusedBlobs).toHaveBeenCalled();
    expect(media.purgeStrayFiles).toHaveBeenCalled();
  });

  it('deletes nothing while the database holds a newer release’s data (a rollback)', async () => {
    media.newerData.mockResolvedValueOnce(['question.hint']);
    await expect(janitor.run(true)).resolves.toEqual({
      ...swept,
      media: 0,
      blobs: 0,
      files: 0,
      deleted: [],
    });
    expect(media.deleteUnused).not.toHaveBeenCalled();
    expect(media.sweepUnusedBlobs).not.toHaveBeenCalled();
    expect(media.purgeStrayFiles).not.toHaveBeenCalled();
  });

  it('still sweeps when older files cannot be moved', async () => {
    media.adoptLegacyFiles.mockRejectedValueOnce(new Error('EACCES'));
    await expect(janitor.run()).resolves.toEqual({ ...swept, adopted: 0 });
    expect(media.purgeStrayFiles).toHaveBeenCalled();
  });

  it('runs at once when an administrator asks, whatever the option, records the pass, frees the lock', async () => {
    media.autoCleanup.mockResolvedValue(false);
    try {
      await expect(janitor.run(true)).resolves.toEqual(swept);
    } finally {
      media.autoCleanup.mockResolvedValue(true);
    }
    expect(redis.set).not.toHaveBeenCalledWith(
      MEDIA_SWEEP_LOCK,
      '1',
      'PX',
      expect.any(Number),
      'NX',
    );
    expect(redis.set).toHaveBeenCalledWith(MEDIA_SWEEP_LAST, expect.stringContaining('"media":2'));
    expect(redis.del).toHaveBeenCalledWith(MEDIA_SWEEP_RUNNING);
  });

  it('never runs two passes at once', async () => {
    redis.set.mockResolvedValueOnce(null); // the running lock is taken
    await expect(janitor.review({ media: ['a'], files: true })).resolves.toBeNull();
    expect(media.deleteUnused).not.toHaveBeenCalled();
    expect(redis.del).not.toHaveBeenCalled();
  });

  it('leaves the pass to the instance holding the lock', async () => {
    redis.set.mockResolvedValueOnce(null);
    await expect(janitor.run()).resolves.toBeNull();
    expect(media.deleteUnused).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    media.deleteUnused.mockRejectedValueOnce(new Error('db down'));
    await expect(janitor.run()).resolves.toBeNull();
  });
});
