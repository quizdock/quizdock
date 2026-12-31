import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { NotFoundException } from '@nestjs/common';
import { unzipSync } from 'fflate';
import type { Response } from 'express';
import { RestorePointDownloadController } from '../http/restore-point-download.controller';
import { writeArchive } from '../restore-points/restore-points';
import type { AdminOperation } from './operation';
import {
  RestorePointsOperations,
  rollbackGuide,
  TICKET_TTL_S,
  ticketKey,
} from './restore-points.operations';

const OLD = '20261120-091503-0.19.0';
const NEW = '20261215-104212-0.20.1';

/** Redis as the operations use it: set with a lifetime, read once. */
class FakeRedis {
  readonly kept = new Map<string, { value: string; ttl: number }>();
  set(key: string, value: string, _ex: 'EX', ttl: number) {
    this.kept.set(key, { value, ttl });
    return Promise.resolve('OK');
  }
  getdel(key: string) {
    const got = this.kept.get(key);
    this.kept.delete(key);
    return Promise.resolve(got?.value ?? null);
  }
}

/** Every count answers after the date it is given: what the page shows as lost. */
function fakePrisma(seen: Date[], asked: object[] = []) {
  const counter = (n: number) => ({
    count: ({ where }: { where: Record<string, { gt: Date }> }) => {
      asked.push(where);
      seen.push(Object.values(where)[0].gt);
      return Promise.resolve(n);
    },
  });
  return {
    quiz: {
      count: ({ where }: { where: Record<string, { gt: Date }> }) => {
        asked.push(where);
        seen.push(Object.values(where)[0].gt);
        return Promise.resolve('updatedAt' in where ? 3 : 1);
      },
    },
    gameSessionLog: counter(4),
    user: counter(2),
    mediaAsset: counter(7),
  };
}

const ENV = ['RESTORE_POINTS_DIR', 'QUIZDOCK_RESTORE_POINTS', 'QUIZDOCK_FLAVOR'] as const;

describe('restore points operations', () => {
  let root: string;
  let redis: FakeRedis;
  let seen: Date[];
  let ops: RestorePointsOperations;
  const saved: Record<string, string | undefined> = {};
  const op = (id: string) => ops.list().find((o) => o.id === id) as AdminOperation;
  // The runner's context, as far as these operations read it.
  const ctx = (file?: Buffer) =>
    ({ attachments: file ? { file: { buffer: file } } : {} }) as unknown as Parameters<
      AdminOperation['run']
    >[0];
  const run = (id: string, params: Record<string, unknown>, file?: Buffer) =>
    op(id).run(ctx(file), op(id).params.parse(params) as never);

  beforeEach(async () => {
    for (const k of ENV) saved[k] = process.env[k];
    root = await mkdtemp(join(tmpdir(), 'rp-ops-'));
    for (const [name, taken] of [
      [OLD, null],
      [NEW, '2026-12-15T09:42:12Z'],
    ] as const) {
      await mkdir(join(root, name, 'media'), { recursive: true });
      await writeFile(join(root, name, 'database.sql'), `dump of ${name}`);
      await writeFile(join(root, name, 'tag'), name.split('-')[2]);
      if (taken) await writeFile(join(root, name, 'taken'), taken);
    }
    process.env.RESTORE_POINTS_DIR = root;
    process.env.QUIZDOCK_RESTORE_POINTS = '2';
    delete process.env.QUIZDOCK_FLAVOR;
    redis = new FakeRedis();
    seen = [];
    ops = new RestorePointsOperations(fakePrisma(seen) as never, redis as never);
  });

  afterEach(async () => {
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await rm(root, { recursive: true, force: true });
  });

  it('lists the points, what going back through each loses, and the disk', async () => {
    const status = await ops.status();
    expect(status.state).toBe('on');
    expect(status.keep).toBe(2);
    expect(status.points.map((p) => p.name)).toEqual([NEW, OLD]);
    expect(status.points[0]).toMatchObject({
      release: '0.20.1',
      tag: '0.20.1',
      takenAt: '2026-12-15T09:42:12.000Z',
      since: { quizzesChanged: 3, quizzesCreated: 1, sessions: 4, accounts: 2, media: 7 },
    });
    // Counted from each point's own date.
    expect(new Set(seen.map((d) => d.toISOString()))).toEqual(
      new Set(['2026-12-15T09:42:12.000Z', '2026-11-20T09:15:03.000Z']),
    );
    expect(status.disk?.totalBytes).toBeGreaterThan(0);
  });

  it('does not count as lost what QuizDock made itself: the samples of the home page', async () => {
    const asked: Record<string, unknown>[] = [];
    ops = new RestorePointsOperations(fakePrisma([], asked) as never, redis as never);
    await ops.status();
    const notOurs = { not: 'system:samples' };
    // By point: quizzes changed and created, accounts, media; a session has no owner to look at.
    expect(asked.filter((w) => 'owner' in w)).toHaveLength(2 * 3);
    for (const where of asked)
      if ('owner' in where) expect(where.owner).toEqual({ oidcSubject: notOurs });
    expect(asked.filter((w) => 'oidcSubject' in w).map((w) => w.oidcSubject)).toEqual([
      notOurs,
      notOurs,
    ]);
  });

  it('says off with no restore points kept, still listing those on disk', async () => {
    process.env.QUIZDOCK_RESTORE_POINTS = '0';
    const status = await ops.status();
    expect(status).toMatchObject({ state: 'off', keep: 0 });
    expect(status.points).toHaveLength(2);
  });

  it('says off when nothing is mounted', async () => {
    delete process.env.RESTORE_POINTS_DIR;
    expect(await ops.status()).toEqual({ state: 'off', keep: 2, points: [], disk: null });
  });

  it('says standalone in the one-container image', async () => {
    process.env.QUIZDOCK_FLAVOR = 'standalone';
    expect(await ops.status()).toEqual({ state: 'standalone', keep: 0, points: [], disk: null });
  });

  it('takes only a point name as parameter', () => {
    for (const id of ['restore-points.delete', 'restore-points.download']) {
      for (const name of ['../x', `${NEW}/..`, '.signing-key', 'x', `${NEW}\n`]) {
        expect(op(id).params.safeParse({ name }).success).toBe(false);
      }
      expect(op(id).params.safeParse({ name: NEW }).success).toBe(true);
    }
  });

  it('deletes a point, and refuses one not there', async () => {
    await run('restore-points.delete', { name: OLD });
    expect((await ops.status()).points.map((p) => p.name)).toEqual([NEW]);
    await expect(run('restore-points.delete', { name: OLD })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses every change when nothing is mounted', async () => {
    delete process.env.RESTORE_POINTS_DIR;
    await expect(run('restore-points.delete', { name: OLD })).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(run('restore-points.download', { name: OLD })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('declares the delete destructive and the download audited', () => {
    expect(op('restore-points.delete').effect).toBe('destructive');
    expect(op('restore-points.download').effect).toBe('write');
    expect(op('restore-points.upload').effect).toBe('write');
    expect(op('restore-points.list').effect).toBe('read');
  });

  describe('rollbackGuide', () => {
    const point = {
      name: NEW,
      release: '0.26.1',
      tag: '0.26.1',
      takenAt: '2026-12-31T13:08:30.000Z',
      bytes: 1,
      ownBytes: 1,
      since: { quizzesChanged: 1, quizzesCreated: 0, sessions: 2, accounts: 0, media: 3 },
    };
    const said = (state: 'on' | 'off' | 'standalone', points = [point], release?: string) =>
      rollbackGuide({ state, keep: 2, points, disk: null }, release)
        .entries.map((e) => ('text' in e ? e.text : ''))
        .join('\n');

    it('says what is lost and the command, for each release', () => {
      const text = said('on');
      expect(text).toContain('1 quiz changed, 2 sessions played, 0 accounts created, 3 media');
      expect(text).toContain('./quizdock rollback 0.26.1');
    });

    it('refuses a release no restore point reaches', () => {
      expect(() => said('on', [point], '0.20.0')).toThrow('No restore point goes back to 0.20.0.');
    });

    it('says what to do without any', () => {
      expect(said('off', [])).toContain('QUIZDOCK_RESTORE_POINTS=2');
      expect(said('standalone', [])).toContain('./quizdock restore');
    });
  });

  describe('download', () => {
    const controller = () => new RestorePointDownloadController(redis as never);
    async function fetchArchive(ticket: string) {
      const res = new PassThrough() as unknown as Response & PassThrough;
      const headers: Record<string, string> = {};
      res.setHeader = ((k: string, v: string) => {
        headers[k] = v;
        return res;
      }) as never;
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      const ended = new Promise((r) => res.on('end', r));
      await controller().download(ticket, res);
      await ended;
      return { headers, body: Buffer.concat(chunks) };
    }

    it('gives a one-minute ticket, good once', async () => {
      const result = await run('restore-points.download', { name: NEW });
      const { ticket, expiresInS } = result.data as { ticket: string; expiresInS: number };
      expect(expiresInS).toBe(TICKET_TTL_S);
      expect(redis.kept.get(ticketKey(ticket))).toEqual({ value: NEW, ttl: 60 });
      const { headers, body } = await fetchArchive(ticket);
      expect(headers['Content-Disposition']).toBe(
        `attachment; filename="quizdock-restore-point-${NEW}.zip"`,
      );
      expect(headers['Cache-Control']).toBe('no-store');
      expect(Object.keys(unzipSync(body))).toContain('database.sql');
      await expect(fetchArchive(ticket)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a point not there, and a ticket it never gave', async () => {
      await expect(
        run('restore-points.download', { name: '20990101-000000-9.9.9' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(fetchArchive('a'.repeat(32))).rejects.toBeInstanceOf(NotFoundException);
      await expect(fetchArchive('../../etc')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a ticket whose point was deleted since', async () => {
      const { ticket } = (await run('restore-points.download', { name: OLD })).data as {
        ticket: string;
      };
      await run('restore-points.delete', { name: OLD });
      await expect(fetchArchive(ticket)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('upload', () => {
    async function archive(name: string): Promise<Buffer> {
      const out = new PassThrough();
      const chunks: Buffer[] = [];
      out.on('data', (c: Buffer) => chunks.push(c));
      const ended = new Promise((r) => out.on('end', r));
      const [, , release] = name.split('-');
      await writeArchive(root, name, { name, release, tag: release, takenAt: new Date() }, out);
      await ended;
      return Buffer.concat(chunks);
    }

    it('takes back what it downloaded', async () => {
      const zip = await archive(OLD);
      await run('restore-points.delete', { name: OLD });
      const result = await run('restore-points.upload', {}, zip);
      expect(result.data).toMatchObject({ name: OLD });
      expect((await ops.status()).points.map((p) => p.name)).toEqual([NEW, OLD]);
    });

    it('refuses without a file, and a point already there', async () => {
      await expect(run('restore-points.upload', {})).rejects.toMatchObject({
        code: 'invalid_params',
      });
      await expect(run('restore-points.upload', {}, await archive(OLD))).rejects.toMatchObject({
        response: { code: 'restore_points.exists' },
      });
    });

    it('refuses what is no archive at all', async () => {
      await expect(
        run('restore-points.upload', {}, Buffer.from('not a zip')),
      ).rejects.toMatchObject({
        response: { code: 'restore_points.archive_invalid' },
      });
      expect((await readdir(root)).filter((n) => n.startsWith('.upload-'))).toEqual([]);
    });
  });
});
