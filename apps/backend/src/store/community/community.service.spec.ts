import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { BUNDLE_VERSION, STEPS_BUNDLE_VERSION } from '../../quizzes/portable/quiz-bundle.schema';
import { downloadStore } from './safe-download';
import { CommunityService, pageOf } from './community.service';
import type { QuizPortableService } from '../../quizzes/portable/quiz-portable.service';
jest.mock('./safe-download', () => ({
  ...jest.requireActual('./safe-download'),
  downloadStore: jest.fn(),
}));
const download = jest.mocked(downloadStore);
const registry = 'https://store.example/registry.json';
const source = 'https://author.example/index.json';
const storeIssues = 'https://store.example/issues';
const takedownsUrl = 'https://store.example/takedowns.json';
const archive = Buffer.from(
  zipSync({
    'quiz.json': strToU8(
      JSON.stringify({
        format: 'quizdock/quiz',
        quiz: { title: 'Ports', language: 'en', license: 'CC0-1.0' },
        items: [
          {
            kind: 'question',
            type: 'single_choice',
            prompt: 'Port?',
            options: [
              { text: 'A', isCorrect: true, color: 'red', shape: 'triangle' },
              { text: 'B', color: 'blue', shape: 'diamond' },
            ],
          },
        ],
      }),
    ),
  }),
);
const index = {
  format: 'quizdock/index',
  version: 1,
  source: {
    host: 'forge.example',
    vendor: 'alice',
    homepage: 'https://author.example',
    issues: 'https://author.example/issues',
  },
  quizzes: [
    {
      id: 'forge.example/alice/ports',
      slug: 'ports',
      url: 'https://author.example/ports.zip',
      sha256: createHash('sha256').update(archive).digest('hex'),
      size: archive.length,
      bundleVersion: 6,
      title: 'Ports',
      language: 'en',
      tags: ['network'],
      license: 'CC0-1.0',
      questionCount: 1,
      updatedAt: '2026-09-29T12:00:00Z',
    },
  ],
};
const json = (v: unknown) => Buffer.from(JSON.stringify(v));
const strFromZip = (bytes: Buffer) =>
  Buffer.from(unzipSync(new Uint8Array(bytes))['quiz.json']).toString('utf8');
describe('Where a quiz of the store is read', () => {
  const home = 'https://github.com/alice/quizdock-store-collection';
  const folder = 'quizzes/ports.quizdock';

  it('is its folder on GitHub, by its short name, or the one its index says there', () => {
    expect(pageOf(`${home}/`, folder, null)).toBe(`${home}/tree/HEAD/${folder}`);
    const sorted = `${home}/tree/main/quizzes/europe/x`;
    expect(pageOf(home, folder, sorted)).toBe(sorted);
  });

  it('is never elsewhere, nor guessed on another forge', () => {
    for (const other of ['https://github.com/mallory/x', `${home}-of-mallory/tree/main/x`])
      expect(pageOf(home, folder, other)).toBe(`${home}/tree/HEAD/${folder}`);
    expect(pageOf('https://forge.example/alice/q', folder, undefined)).toBe(
      'https://forge.example/alice/q',
    );
    expect(pageOf(null, folder, `${home}/x`)).toBeNull();
  });
});

describe('CommunityService', () => {
  const env = process.env;
  let service: CommunityService;
  const portable = { importBundle: jest.fn() };
  beforeEach(() => {
    process.env = {
      ...env,
      QUIZ_STORE_URL: registry,
      QUIZ_STORE_HOSTS: 'author.example,assets.example',
    };
    jest.resetAllMocks();
    service = new CommunityService(portable as unknown as QuizPortableService);
    download.mockImplementation(async (url) => {
      if (url === registry)
        return json({
          format: 'quizdock/registry',
          version: 1,
          sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
          reports: storeIssues,
        });
      if (url === source) return json(index);
      return archive;
    });
  });
  afterEach(() => {
    process.env = env;
  });
  describe('the likes counter its registry names', () => {
    const counter = 'https://store.example/counter';
    const answer = (named: object, totals?: unknown) =>
      download.mockImplementation(async (url) => {
        if (url === registry)
          return json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
            ...named,
          });
        if (url === source) return json(index);
        if (totals === undefined) throw new Error('unreachable');
        return json(totals);
      });
    const totals = {
      format: 'quizdock/likes',
      version: 1,
      generatedAt: '2026-12-29T04:00:00.000Z',
      quizzes: { 'forge.example/alice/ports': 12 },
    };
    const read = async () => {
      const { entries } = await service.list();
      expect(entries).toHaveLength(1);
      return service.counterFor(entries[0].key);
    };

    it('none without the field: no heart, nothing asked', async () => {
      answer({});
      expect(await read()).toBeNull();
      expect(service.counters().size).toBe(0);
      expect(download).toHaveBeenCalledTimes(2);
    });

    it('its totals, from the file beside the registry or from the counter itself', async () => {
      answer({ likes: `${counter}/`, likesTotals: 'https://store.example/likes.json' }, totals);
      expect(await read()).toMatchObject({
        quizId: 'forge.example/alice/ports',
        counter: { url: counter, totals: totals.quizzes },
      });
      expect(download.mock.calls.map(([url]) => url)).toContain('https://store.example/likes.json');
      service = new CommunityService(portable as unknown as QuizPortableService);
      answer({ likes: counter }, totals);
      await read();
      expect(download.mock.calls.map(([url]) => url)).toContain(`${counter}/likes.json`);
    });

    it('unreadable totals leave the heart, without its number', async () => {
      answer({ likes: counter });
      expect(await read()).toMatchObject({ counter: { totals: {}, countedAt: null } });
    });

    it('a counter on a host the operator did not allow is no counter', async () => {
      answer({ likes: 'https://elsewhere.example' }, totals);
      expect(await read()).toBeNull();
    });
  });

  it('makes no outgoing request when disabled', async () => {
    process.env.QUIZ_STORE_URL = '';
    expect(await service.list()).toEqual({
      enabled: false,
      entries: [],
      selections: [],
      unavailable: [],
    });
    await expect(service.take('host', 'x')).rejects.toThrow('community.disabled');
    expect(download).not.toHaveBeenCalled();
    expect(portable.importBundle).not.toHaveBeenCalled();
  });
  it('is also disabled when the registry variable is unset', async () => {
    delete process.env.QUIZ_STORE_URL;
    expect(await service.list()).toMatchObject({ enabled: false });
    expect(download).not.toHaveBeenCalled();
  });
  it('refuses a bundle outside the source base even on an allowed host', async () => {
    download.mockImplementation(async (url) =>
      url === registry
        ? json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
          })
        : json({
            ...index,
            quizzes: [{ ...index.quizzes[0], url: 'https://assets.example/ports.zip' }],
          }),
    );
    expect((await service.list()).entries).toEqual([]);
    expect(portable.importBundle).not.toHaveBeenCalled();
  });
  it('coalesces bundle previews and expires the cached bytes', async () => {
    const entry = (await service.list()).entries[0];
    await Promise.all([
      service.preview(entry.key),
      service.preview(entry.key),
      service.take('host', entry.key),
    ]);
    expect(download).toHaveBeenCalledTimes(3);
    const date = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60_000 + 1);
    try {
      await service.preview(entry.key);
      expect(download).toHaveBeenCalledTimes(6);
    } finally {
      date.mockRestore();
    }
  });
  it('evicts older bundles when the entry count limit is reached', async () => {
    const quizzes = Array.from({ length: 5 }, (_, i) => ({
      ...index.quizzes[0],
      id: `forge.example/alice/ports-${i}`,
      slug: `ports-${i}`,
      url: `https://author.example/ports-${i}.zip`,
    }));
    download.mockImplementation(async (url) =>
      url === registry
        ? json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
          })
        : url === source
          ? json({ ...index, quizzes })
          : archive,
    );
    const entries = (await service.list()).entries;
    for (const entry of entries) await service.preview(entry.key);
    expect(download).toHaveBeenCalledTimes(7);
    await service.preview(entries[0].key);
    expect(download).toHaveBeenCalledTimes(8);
  });
  it('does not reuse cached bytes when the source checksum changes', async () => {
    const entry = (await service.list()).entries[0];
    await service.preview(entry.key);
    const changed = Buffer.from(
      zipSync({
        'quiz.json': strToU8(
          JSON.stringify({
            format: 'quizdock/quiz',
            quiz: { title: 'Ports', language: 'en', license: 'CC0-1.0' },
            items: [{ kind: 'question', type: 'poll', prompt: 'Updated?', options: [] }],
          }),
        ),
      }),
    );
    download.mockImplementation(async (url) =>
      url === registry
        ? json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
          })
        : url === source
          ? json({
              ...index,
              quizzes: [
                {
                  ...index.quizzes[0],
                  size: changed.length,
                  sha256: createHash('sha256').update(changed).digest('hex'),
                },
              ],
            })
          : changed,
    );
    const date = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_001);
    try {
      expect((await service.preview(entry.key)).questions[0].prompt).toBe('Updated?');
    } finally {
      date.mockRestore();
    }
    expect(download).toHaveBeenCalledTimes(6);
  });
  it('serves only referenced, byte-verified media from the shared preview cache', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jbuUAAAAASUVORK5CYII=',
      'base64',
    );
    const bytes = Buffer.from(
      zipSync({
        'quiz.json': strToU8(
          JSON.stringify({
            format: 'quizdock/quiz',
            quiz: { title: 'Ports', language: 'en', license: 'CC0-1.0', cover: 'media/image.png' },
            items: [
              {
                kind: 'question',
                type: 'single_choice',
                prompt: 'Image?',
                media: 'media/image.png',
                options: [
                  { text: 'A', color: 'red', shape: 'triangle', isCorrect: true },
                  { text: 'B', color: 'blue', shape: 'diamond' },
                ],
              },
            ],
          }),
        ),
        'media/image.png': png,
      }),
    );
    download.mockImplementation(async (url) => {
      if (url === registry)
        return json({
          format: 'quizdock/registry',
          version: 1,
          sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
        });
      if (url === source)
        return json({
          ...index,
          quizzes: [
            {
              ...index.quizzes[0],
              size: bytes.length,
              sha256: createHash('sha256').update(bytes).digest('hex'),
            },
          ],
        });
      return bytes;
    });
    const entry = (await service.list()).entries[0];
    const preview = await service.preview(entry.key);
    expect(Object.values(preview.media)).toEqual([
      `/api/v1/community-store/${entry.key}/media/image.png`,
    ]);
    expect(await service.readMedia(entry.key, 'image.png')).toEqual({
      bytes: png,
      mime: 'image/png',
    });
    await expect(service.readMedia(entry.key, '../quiz.json')).rejects.toThrow(
      'store.entry_not_found',
    );
    await expect(service.readMedia(entry.key, 'absent.png')).rejects.toThrow(
      'store.entry_not_found',
    );
    expect(download).toHaveBeenCalledTimes(3);
  });
  it('lists provenance and a report link, coalesces and caches requests', async () => {
    const [a, b] = await Promise.all([service.list(), service.list()]);
    expect(a).toEqual(b);
    expect(download).toHaveBeenCalledTimes(2);
    expect(a.entries[0]).toMatchObject({ author: 'alice', registry, source, license: 'CC0-1.0' });
    // An older index says none of these.
    expect(a.entries[0]).toMatchObject({ domain: null, audience: null, difficulty: null });
    expect(a.entries[0].reportUrl).toMatch(/^https:\/\/store\.example\/issues\/new\?title=/);
    expect(a.entries[0]).not.toHaveProperty('url');
    await service.list();
    expect(download).toHaveBeenCalledTimes(2);
  });
  it('has no report link when the registry names no place for reports', async () => {
    download.mockImplementation(async (url) =>
      url === registry
        ? json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
          })
        : url === source
          ? json(index)
          : archive,
    );
    expect((await service.list()).entries[0].reportUrl).toBeNull();
  });
  it('finds a quiz of the project in its own collection first, and says when it is another store’s', async () => {
    const official = 'https://github.com/quizdock/quizdock-store-samples/index.json';
    const indexOf = (revision: number) =>
      json({
        ...index,
        source: { ...index.source, host: 'github.com', vendor: 'quizdock' },
        quizzes: [{ ...index.quizzes[0], id: 'github.com/quizdock/ports', revision }],
      });
    const serve = (...sources: string[]) => {
      process.env.QUIZ_STORE_HOSTS = 'author.example,github.com';
      service = new CommunityService(portable as unknown as QuizPortableService);
      download.mockImplementation(async (url) => {
        if (url === registry)
          return json({
            format: 'quizdock/registry',
            version: 1,
            sources: sources.map((at) => ({ host: 'github.com', vendor: 'quizdock', index: at })),
          });
        if (url === source) return indexOf(99);
        return json({
          ...JSON.parse(indexOf(12).toString()),
          quizzes: [
            {
              ...index.quizzes[0],
              id: 'github.com/quizdock/ports',
              revision: 12,
              url: 'https://github.com/quizdock/quizdock-store-samples/ports.zip',
            },
          ],
        });
      });
    };
    serve(source, official);
    expect(await service.find('github.com/quizdock/quizdock-store-samples/ports')).toMatchObject({
      revision: 12,
      official: true,
    });
    serve(source);
    expect(await service.find('github.com/quizdock/quizdock-store-samples/ports')).toMatchObject({
      revision: 99,
      official: false,
    });
    serve(source, 'https://github.com/quizdock/../mallory/index.json');
    expect(await service.find('github.com/quizdock/quizdock-store-samples/ports')).toMatchObject({
      revision: 99,
      official: false,
    });
  });

  describe('the selections of an index', () => {
    const selection = (over: object = {}) => ({
      kind: 'selection',
      id: 'forge.example/alice/selections/tour',
      slug: 'tour',
      preview: 'https://author.example/tour.preview.webp',
      sha256: 'a'.repeat(64),
      revision: 2,
      updatedAt: null,
      name: 'Tour',
      description: null,
      language: 'en',
      quizzes: [
        { id: 'forge.example/alice/ports', mode: 'auto', autoStart: false },
        { id: 'github.com/quizdock/discover-japan', mode: 'manual', autoStart: true },
      ],
      ...over,
    });
    const listed = async (...selections: unknown[]) => {
      const usual = download.getMockImplementation()!;
      download.mockImplementation(async (url, ...rest) =>
        url === source ? json({ ...index, selections }) : usual(url, ...rest),
      );
      return service.list();
    };

    it('are listed whole, with their picture and where to report them', async () => {
      const { selections, entries } = await listed(selection());
      expect(entries).toHaveLength(1);
      expect(selections).toEqual([
        {
          key: expect.stringMatching(/^[a-f0-9]{64}$/),
          id: 'forge.example/alice/selections/tour',
          name: 'Tour',
          description: null,
          language: 'en',
          author: 'alice',
          source,
          page: 'https://author.example',
          reportUrl: expect.stringContaining('selections%2Ftour'),
          updatedAt: null,
          version: 'a'.repeat(64),
          revision: 2,
          picture: true,
          quizzes: [
            selection().quizzes[0],
            {
              ...selection().quizzes[1],
              id: 'github.com/quizdock/quizdock-store-samples/discover-japan',
            },
          ],
        },
      ]);
      expect((await service.selection(selections[0].key)).name).toBe('Tour');
      await expect(service.selection('b'.repeat(64))).rejects.toThrow('store.selection_not_found');
    });

    it('one that cannot be read is left out alone, its source kept', async () => {
      const line = { id: 'forge.example/alice/ports', mode: 'manual', autoStart: true };
      /** One with an identity of its own, its lines alone at fault. */
      const lines = (slug: string, quizzes: object[]) =>
        selection({ id: `forge.example/alice/selections/${slug}`, slug, quizzes });
      const { selections, entries, unavailable } = await listed(
        selection(),
        'nonsense',
        selection({ id: 'forge.example/bob/selections/tour' }),
        lines('empty', []),
        lines('twice', [line, line]),
        lines('local', [{ ...line, id: 'local:01ABC' }]),
        lines('relative', [{ ...line, id: './ports' }]),
        lines(
          'long',
          Array.from({ length: 51 }, (_, i) => ({ ...line, id: `f.example/a/q${i}` })),
        ),
      );
      expect(selections.map((s) => s.id)).toEqual(['forge.example/alice/selections/tour']);
      expect(entries).toHaveLength(1);
      expect(unavailable).toEqual([]);
    });

    it('none from an index of before, nor a picture outside its source', async () => {
      expect((await service.list()).selections).toEqual([]);
      service = new CommunityService(portable as unknown as QuizPortableService);
      const { selections } = await listed(selection({ preview: 'https://assets.example/x.webp' }));
      expect(selections[0].picture).toBe(false);
    });
  });

  describe('two collections of one account', () => {
    const other = 'https://author.example/history.json';
    const collection = (repository: string, more: object = {}, said: object = { repository }) => ({
      ...index,
      source: { ...index.source, homepage: null, ...said },
      ...more,
    });
    const line = { id: 'forge.example/alice/ports', mode: 'manual', autoStart: true };
    const tour = {
      id: 'forge.example/alice/selections/tour',
      slug: 'tour',
      sha256: 'a'.repeat(64),
      name: 'Tour',
      language: 'en',
      quizzes: [{ ...line, address: 'forge.example/alice/history/ports' }, line],
    };
    const serve = (first: object, second: object, named: object = {}, takedowns: object[] = []) => {
      service = new CommunityService(portable as unknown as QuizPortableService);
      download.mockImplementation(async (url) => {
        const alice = { host: 'forge.example', vendor: 'alice' };
        if (url === registry)
          return json({
            format: 'quizdock/registry',
            version: 1,
            sources: [
              { ...alice, index: source },
              { ...alice, index: other },
            ],
            ...named,
          });
        if (url === takedownsUrl)
          return json({ format: 'quizdock/takedowns', version: 1, quizzes: takedowns });
        if (url.endsWith('likes.json')) throw new Error('unreachable');
        // The first answers last: the order of the registry decides, not theirs.
        if (url === source) await new Promise((done) => setTimeout(done, 20));
        return json(url === source ? first : second);
      });
    };
    const both = () =>
      [collection('geography'), collection('history', { selections: [tour] })] as const;

    it('may each have a quiz of one short name, told apart by its whole address', async () => {
      serve(...both());
      const { entries, selections } = await service.list();
      expect(entries.map((e) => e.id).sort()).toEqual([
        'forge.example/alice/geography/ports',
        'forge.example/alice/history/ports',
      ]);
      expect(selections.map((s) => s.id)).toEqual(['forge.example/alice/history/selections/tour']);
      // The second line is written the former way: the first collection's.
      expect(selections[0].quizzes.map((q) => q.id)).toEqual([
        'forge.example/alice/history/ports',
        'forge.example/alice/geography/ports',
      ]);
    });

    it('a quiz a selection names by both its addresses is one line of it', async () => {
      const twice = {
        ...tour,
        quizzes: [
          { ...tour.quizzes[1], address: 'forge.example/alice/geography/ports' },
          ...tour.quizzes,
        ],
      };
      serve(collection('geography'), collection('history', { selections: [twice] }));
      const { selections } = await service.list();
      expect(selections[0].quizzes.map((q) => q.id)).toEqual([
        'forge.example/alice/geography/ports',
        'forge.example/alice/history/ports',
      ]);
    });

    it('a former address is the first collection’s; any other is left as it is', async () => {
      serve(...both());
      const quiz = (address: string) => service.addressOf(address, 'quiz');
      expect(await quiz('forge.example/alice/ports')).toBe('forge.example/alice/geography/ports');
      expect(await service.addressOf('forge.example/alice/selections/tour', 'selection')).toBe(
        'forge.example/alice/history/selections/tour',
      );
      for (const same of ['forge.example/alice/history/ports', 'forge.example/bob/x', 'local:01A'])
        expect(await quiz(same)).toBe(same);
    });

    it('the project’s former addresses are told without reading a store', async () => {
      process.env.QUIZ_STORE_URL = '';
      const samples = 'github.com/quizdock/quizdock-store-samples';
      expect(await service.addressOf('github.com/quizdock/ports', 'quiz')).toBe(`${samples}/ports`);
      expect(await service.addressOf('github.com/quizdock/selections/tour', 'selection')).toBe(
        `${samples}/selections/tour`,
      );
      expect(await service.addressOf(`${samples}/ports`, 'quiz')).toBe(`${samples}/ports`);
      expect(download).not.toHaveBeenCalled();
    });

    it('an index that does not say its repository is known by its home page', async () => {
      const homepage = 'https://forge.example/alice/geography';
      const elsewhere = 'https://forge.example/mallory/geography';
      serve(collection('', {}, { homepage }), collection('', {}, { homepage: elsewhere }));
      expect((await service.list()).entries.map((e) => e.id).sort()).toEqual([
        'forge.example/alice/geography/ports',
        'forge.example/alice/ports',
      ]);
    });

    it('likes kept under the former address go to one of the two', async () => {
      serve(...both(), { likes: 'https://store.example/counter' });
      await service.list();
      const counted = [...service.counters().values()].map(({ quizId, former }) => [
        quizId,
        former,
      ]);
      expect(counted.sort()).toEqual([
        ['forge.example/alice/geography/ports', 'forge.example/alice/ports'],
        ['forge.example/alice/history/ports', 'forge.example/alice/history/ports'],
      ]);
    });

    describe('taken down', () => {
      const named = { takedowns: takedownsUrl };
      const former = { id: 'forge.example/alice/ports' };
      const one = [{ ...former, address: 'forge.example/alice/history/ports' }];
      /** The same two, read on their forge: their addresses in the registry name the repository. */
      const onForge = (repository: string) => {
        const at = (name: string) => `https://forge.example/alice/${name}`;
        process.env.QUIZ_STORE_HOSTS = 'forge.example';
        service = new CommunityService(portable as unknown as QuizPortableService);
        download.mockImplementation(async (url) => {
          const alice = { host: 'forge.example', vendor: 'alice' };
          if (url === registry)
            return json({
              format: 'quizdock/registry',
              version: 1,
              sources: ['geography', 'history'].map((name) => ({
                ...alice,
                index: `${at(name)}/index.json`,
              })),
              ...named,
            });
          if (url === takedownsUrl)
            return json({ format: 'quizdock/takedowns', version: 1, quizzes: one });
          const name = url.includes('/geography/') ? 'geography' : 'history';
          return json({
            ...collection(name === 'history' ? repository : name),
            quizzes: [{ ...index.quizzes[0], url: `${at(name)}/ports.zip` }],
          });
        });
      };

      it('one alone by its address, which its author cannot change', async () => {
        for (const said of ['history', 'elsewhere', 'geography']) {
          onForge(said);
          expect((await service.list()).entries.map((e) => e.id)).toEqual([
            'forge.example/alice/geography/ports',
          ]);
        }
      });

      it('by the former one too, when only the author names the repository', async () => {
        // Read as plain files: renaming it in the index would bring the quiz back.
        serve(collection('geography'), collection('renamed'), named, one);
        expect((await service.list()).entries).toEqual([]);
        serve(...both(), named, [former]);
        expect((await service.list()).entries).toEqual([]);
      });
    });

    it('the project’s collection keeps its address when its index does not say it', async () => {
      const quizdock = { host: 'github.com', vendor: 'quizdock' };
      service = new CommunityService(portable as unknown as QuizPortableService);
      download.mockImplementation(async (url) =>
        url === registry
          ? json({
              format: 'quizdock/registry',
              version: 1,
              sources: [{ ...quizdock, index: source }],
            })
          : json({
              ...index,
              source: quizdock,
              quizzes: [{ ...index.quizzes[0], id: 'github.com/quizdock/ports' }],
            }),
      );
      expect((await service.list()).entries.map((e) => e.id)).toEqual([
        'github.com/quizdock/quizdock-store-samples/ports',
      ]);
    });

    it('a slow store does not hold up what a host has: a short wait, once', async () => {
      jest.useFakeTimers();
      try {
        service = new CommunityService(portable as unknown as QuizPortableService);
        download.mockImplementation(() => new Promise(() => undefined));
        const kept = ['forge.example/alice/ports', 'forge.example/alice/rivers'];
        const both = Promise.all(kept.map((address) => service.addressOf(address, 'quiz')));
        await jest.advanceTimersByTimeAsync(2_000);
        expect(await both).toEqual(kept);
        // The store still does not answer: no second wait.
        expect(await service.addressOf(kept[0], 'quiz')).toBe(kept[0]);
      } finally {
        jest.useRealTimers();
      }
    });
  });
  describe('takedowns', () => {
    const later = { ...index.quizzes[0], id: 'forge.example/alice/later', slug: 'later' };
    const serveTakedowns = (takedowns: () => Promise<Buffer>) =>
      download.mockImplementation(async (url) => {
        if (url === registry)
          return json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
            reports: storeIssues,
            takedowns: takedownsUrl,
          });
        if (url === takedownsUrl) return takedowns();
        if (url === source) return json({ ...index, quizzes: [index.quizzes[0], later] });
        return archive;
      });
    const list = (quizzes: object[]) => json({ format: 'quizdock/takedowns', version: 1, quizzes });

    it('leaves out a quiz taken down by its id, and keeps its source', async () => {
      serveTakedowns(async () => list([{ id: 'forge.example/alice/ports' }]));
      const catalogue = await service.list();
      expect(catalogue.entries.map((e) => e.id)).toEqual(['forge.example/alice/later']);
      expect(catalogue.unavailable).toEqual([]);
    });
    it('takes down one version by its sha256, so a fixed one comes back', async () => {
      serveTakedowns(async () =>
        list([{ id: 'forge.example/alice/ports', sha256: 'f'.repeat(64) }]),
      );
      expect((await service.list()).entries.map((e) => e.id)).toEqual([
        'forge.example/alice/ports',
        'forge.example/alice/later',
      ]);
      service = new CommunityService(portable as unknown as QuizPortableService);
      serveTakedowns(async () =>
        list([{ id: 'forge.example/alice/ports', sha256: index.quizzes[0].sha256 }]),
      );
      expect((await service.list()).entries.map((e) => e.id)).toEqual([
        'forge.example/alice/later',
      ]);
    });
    it.each([
      ['unreachable', async () => Promise.reject(new Error('down'))],
      ['not a takedowns file', async () => json({ format: 'other' })],
    ])('keeps the store open when the takedowns are %s', async (_label, takedowns) => {
      serveTakedowns(takedowns);
      const catalogue = await service.list();
      expect(catalogue.entries).toHaveLength(2);
      expect(catalogue.unavailable).toEqual([]);
    });
  });
  it('never imports bytes with a wrong checksum', async () => {
    const entry = (await service.list()).entries[0];
    download.mockResolvedValueOnce(Buffer.alloc(archive.length));
    await expect(service.take('host', entry.key)).rejects.toThrow('community.download_failed');
    expect(portable.importBundle).not.toHaveBeenCalled();
    await service.take('host', entry.key);
    expect(portable.importBundle).toHaveBeenCalledTimes(1);
  });
  it('a source it cannot read is said unavailable, the others still listed', async () => {
    const other = 'https://author.example/bob/index.json';
    const theirs = {
      ...index,
      source: { ...index.source, vendor: 'bob' },
      quizzes: [
        {
          ...index.quizzes[0],
          id: 'forge.example/bob/ports',
          url: 'https://author.example/bob/ports.zip',
        },
      ],
    };
    download.mockImplementation(async (url) =>
      url === registry
        ? json({
            format: 'quizdock/registry',
            version: 1,
            sources: [
              { host: 'forge.example', vendor: 'alice', index: source },
              { host: 'forge.example', vendor: 'bob', index: other },
            ],
          })
        : json(url === other ? theirs : { invalid: true }),
    );
    const catalogue = await service.list();
    expect(catalogue).toMatchObject({ enabled: true, selections: [], unavailable: [source] });
    expect(catalogue.entries.map((e) => e.id)).toEqual(['forge.example/bob/ports']);
  });
  describe('reads a quiz of any version a QuizDock exports', () => {
    const samples = join(__dirname, '../../../samples/discover-china');
    const sample = JSON.parse(readFileSync(join(samples, 'quiz.json'), 'utf8')) as {
      version: number;
      steps: { type: string; prompt?: string }[];
    };
    const zip = (manifest: unknown, media: Record<string, Uint8Array> = {}) =>
      Buffer.from(zipSync({ 'quiz.json': strToU8(JSON.stringify(manifest)), ...media }));
    const legacy = JSON.parse(strFromZip(archive)) as Record<string, unknown>;
    const cases = [
      {
        version: 9,
        bytes: zip({ ...legacy, version: 9 }),
        questions: 1,
        slides: 0,
        prompt: 'Port?',
      },
      {
        version: 10,
        bytes: zip({ ...legacy, version: 10 }),
        questions: 1,
        slides: 0,
        prompt: 'Port?',
      },
      {
        version: sample.version,
        bytes: zip(
          sample,
          Object.fromEntries(
            readdirSync(join(samples, 'media')).map((name) => [
              `media/${name}`,
              new Uint8Array(readFileSync(join(samples, 'media', name))),
            ]),
          ),
        ),
        questions: sample.steps.filter((step) => step.type !== 'slide').length,
        slides: sample.steps.filter((step) => step.type === 'slide').length,
        prompt: sample.steps.find((step) => step.type !== 'slide')!.prompt,
      },
    ];
    const serve = (quizzes: object[], bytes: Buffer, sourceFields: object = {}) =>
      download.mockImplementation(async (url) => {
        if (url === registry)
          return json({
            format: 'quizdock/registry',
            version: 1,
            sources: [{ host: 'forge.example', vendor: 'alice', index: source }],
            reports: storeIssues,
          });
        if (url === source)
          return json({ ...index, source: { ...index.source, ...sourceFields }, quizzes });
        return bytes;
      });
    const entryOf = (c: (typeof cases)[number], title = 'Ports') => ({
      ...index.quizzes[0],
      sha256: createHash('sha256').update(c.bytes).digest('hex'),
      size: c.bytes.length,
      bundleVersion: c.version,
      title,
      questionCount: c.questions,
    });

    it('the samples are written in the version of a quiz of steps', () => {
      expect(sample.version).toBe(STEPS_BUNDLE_VERSION);
    });

    it.each(cases)('version $version: listed, previewed and taken', async (c) => {
      const title = c.version === sample.version ? 'Discover China' : 'Ports';
      serve([{ ...entryOf(c, title), language: 'en', license: 'CC-BY-4.0' }], c.bytes);
      if (c.version !== sample.version) serve([entryOf(c)], c.bytes);
      const [entry] = (await service.list()).entries;
      expect(entry).toBeDefined();
      const preview = await service.preview(entry.key);
      expect(preview).toMatchObject({ title, invalid: null });
      expect(preview.questions).toHaveLength(c.questions);
      expect(preview.questions[0].prompt).toBe(c.prompt);
      expect(preview.slides).toHaveLength(c.slides);
      portable.importBundle.mockResolvedValue({ id: 'copy' });
      expect(await service.take('host', entry.key)).toEqual({ id: 'copy' });
      expect(portable.importBundle).toHaveBeenCalledWith(
        'host',
        {
          buffer: c.bytes,
          mimetype: 'application/zip',
        },
        {
          ready: true,
          store: { source: entry.id, version: entry.version, revision: entry.revision },
          another: false,
        },
      );
    });

    it('lists a quiz written by hand, without a version (0), and the rest of its source', async () => {
      const byHand = { ...index.quizzes[0], id: 'forge.example/alice/hand', slug: 'hand' };
      const usual = download.getMockImplementation()!;
      download.mockImplementation(async (url, ...rest) =>
        url === source
          ? json({ ...index, quizzes: [...index.quizzes, { ...byHand, bundleVersion: 0 }] })
          : usual(url, ...rest),
      );
      const { entries, unavailable } = await service.list();
      expect(entries.map((e) => e.id)).toEqual([index.quizzes[0].id, byHand.id]);
      expect(unavailable).toEqual([]);
    });

    it('leaves out alone a quiz of a version this instance cannot read yet', async () => {
      serve(
        [
          entryOf(cases[0]),
          {
            ...entryOf(cases[0]),
            id: 'forge.example/alice/later',
            slug: 'later',
            bundleVersion: BUNDLE_VERSION + 1,
          },
        ],
        cases[0].bytes,
      );
      const catalogue = await service.list();
      expect(catalogue.unavailable).toEqual([]);
      expect(catalogue.entries.map((e) => e.id)).toEqual(['forge.example/alice/ports']);
    });

    // The store's CLI writes null for a homepage or an issues page it was not given.
    it("lists a source without a homepage or an issues page, reports still going to the store's", async () => {
      serve([entryOf(cases[0])], cases[0].bytes, { homepage: null, issues: null });
      const catalogue = await service.list();
      expect(catalogue.unavailable).toEqual([]);
      expect(catalogue.entries).toEqual([expect.objectContaining({ homepage: null })]);
      expect(catalogue.entries[0].reportUrl).toMatch(/^https:\/\/store\.example\/issues\/new/);
    });

    // A bundle's date is optional, and the store's action writes null for one without.
    it.each([
      ['null', { updatedAt: null }],
      ['absent', { updatedAt: undefined }],
    ])('lists a quiz whose date is %s, as a hand-written bundle has none', async (_label, date) => {
      serve([{ ...entryOf(cases[0]), ...date }], cases[0].bytes);
      const catalogue = await service.list();
      expect(catalogue.unavailable).toEqual([]);
      expect(catalogue.entries).toEqual([
        expect.objectContaining({ id: 'forge.example/alice/ports', updatedAt: null }),
      ]);
    });

    describe("a quiz's picture", () => {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        'base64',
      );
      const picture = 'https://author.example/ports.quizdock.preview.png';
      it('is announced when published beside the zip, and read through this server', async () => {
        serve([{ ...entryOf(cases[0]), preview: picture }], cases[0].bytes);
        const [entry] = (await service.list()).entries;
        expect(entry).toMatchObject({ picture: true });
        expect(entry).not.toHaveProperty('preview');
        download.mockImplementation(async (url) => (url === picture ? png : Buffer.alloc(0)));
        expect(await service.readPicture(entry.key)).toEqual({ bytes: png, mime: 'image/png' });
        // Kept: a second card showing it asks the store nothing.
        expect(await service.readPicture(entry.key)).toEqual({ bytes: png, mime: 'image/png' });
        expect(download.mock.calls.filter(([url]) => url === picture)).toHaveLength(1);
      });
      it.each([
        ['absent', undefined],
        ['null', null],
        ['outside its source', 'https://elsewhere.example/ports.png'],
      ])('is none when %s, the quiz still listed', async (_label, preview) => {
        serve([{ ...entryOf(cases[0]), preview }], cases[0].bytes);
        const catalogue = await service.list();
        expect(catalogue.unavailable).toEqual([]);
        expect(catalogue.entries[0]).toMatchObject({ picture: false });
        await expect(service.readPicture(catalogue.entries[0].key)).rejects.toThrow(
          'store.entry_not_found',
        );
      });
      it('is refused when what the store serves is neither WebP nor PNG', async () => {
        serve([{ ...entryOf(cases[0]), preview: picture }], cases[0].bytes);
        const [entry] = (await service.list()).entries;
        download.mockImplementation(async () => Buffer.from('<svg onload="x"/>'));
        await expect(service.readPicture(entry.key)).rejects.toThrow('store.entry_not_found');
      });
    });
  });
  it('rejects arbitrary import keys without downloading an artifact', async () => {
    await expect(service.take('host', 'arbitrary-url')).rejects.toThrow('store.entry_not_found');
    expect(download).toHaveBeenCalledTimes(2);
  });
});
