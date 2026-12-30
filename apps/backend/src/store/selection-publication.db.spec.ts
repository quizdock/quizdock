import { strFromU8, unzipSync } from 'fflate';
import { PrismaService } from '../prisma/prisma.service';
import type { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import type { CommunityService } from './community/community.service';
import type { LocalSelectionEntry, LocalSelectionsService } from './local-selections.service';
import { SelectionPublicationService } from './selection-publication.service';
import type { StoreService } from './store.service';

/** A selection made a file for a collection, on the test database (SPECIFICATIONS-STORE-SELECTIONS §6). */
describe('Publishing a selection (integration)', () => {
  let prisma: PrismaService;
  let service: SelectionPublicationService;
  let ann: string;
  let bob: string;
  /** The installed quizzes their host changed. */
  const changed = new Set<string>();
  /** This server's store: the quizzes there, and the selections. */
  const entries = new Set<string>();
  const here = new Map<string, LocalSelectionEntry>();
  const share = jest.fn(async (_user: unknown, quizId: string) => {
    const id = quizId.replace(/^../, '7Z');
    await prisma.quiz.update({ where: { id: quizId }, data: { publicationId: id } });
    entries.add(id);
    return { id };
  });
  const stamp = Date.now();
  const webp = Buffer.from(
    'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
    'base64',
  );

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    service = new SelectionPublicationService(
      prisma,
      {
        isUntouched: async ({ id }: { id: string }) => !changed.has(id),
      } as unknown as QuizPortableService,
      { entryIds: async () => new Set(entries), share } as unknown as StoreService,
      {
        find: async (id: string) => here.get(id),
        put: async (entry: LocalSelectionEntry) => void here.set(entry.id, entry),
      } as unknown as LocalSelectionsService,
      { addressOf: async (address: string) => address } as unknown as CommunityService,
    );
    const user = async (name: string) =>
      (
        await prisma.user.create({
          data: { oidcSubject: `local:pub-${name}-${stamp}`, displayName: name, roles: ['host'] },
        })
      ).id;
    ann = await user('Ann');
    bob = await user('Bob');
  });
  afterEach(async () => {
    changed.clear();
    entries.clear();
    here.clear();
    share.mockClear();
    await prisma.selection.deleteMany({ where: { ownerId: ann } });
    await prisma.quiz.deleteMany({ where: { ownerId: { in: [ann, bob] } } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [ann, bob] } } });
    await prisma.$disconnect();
  });

  const quiz = async (over: Record<string, unknown> = {}) =>
    (await prisma.quiz.create({ data: { ownerId: ann, title: 'Ports', ...over } })).id;
  const published = (slug: string) => ({ slug, communityAt: new Date() });
  const selection = async (name: string, ...quizIds: string[]) =>
    (
      await prisma.selection.create({
        data: {
          ownerId: ann,
          name,
          description: 'By boat.',
          items: {
            create: quizIds.map((quizId, orderIndex) => ({
              quizId,
              orderIndex,
              mode: orderIndex ? 'manual' : 'auto',
            })),
          },
        },
      })
    ).id;
  const made = async (id: string, over: object = {}) => {
    const { filename, zip } = await service.export(id, ann, {
      fromStore: [],
      ...over,
    });
    const files = unzipSync(new Uint8Array(zip));
    return {
      filename,
      files: Object.keys(files),
      said: JSON.parse(strFromU8(files['selection.json'])),
      readme: strFromU8(files['README.md']),
    };
  };

  it('names a quiz of the store by its id, one’s own by its short name, in order and at its pace', async () => {
    const id = await selection(
      'Tour d’Europe',
      await quiz({ ...published('ports'), language: 'en' }),
      await quiz({ storeSource: 'forge.example/bob/rivers', language: 'en' }),
    );
    const { filename, files, said, readme } = await made(id);
    expect(filename).toBe('tour-d-europe.quizdock-selection.zip');
    // Never a file alone: macOS would unzip it without its folder.
    expect(files.sort()).toEqual(['README.md', 'selection.json']);
    expect(readme).toBe('# Tour d’Europe\n\nBy boat.\n\n1. Ports\n2. Ports\n');
    expect(said).toEqual({
      format: 'quizdock/selection',
      version: 1,
      slug: 'tour-d-europe',
      revision: 1,
      name: 'Tour d’Europe',
      description: 'By boat.',
      language: 'en',
      updatedAt: expect.stringMatching(/^\d{4}-.*Z$/),
      quizzes: [
        { quiz: './ports', mode: 'auto', autoStart: true },
        { quiz: 'forge.example/bob/rivers', mode: 'manual', autoStart: true },
      ],
    });
    expect(await service.report(id, ann)).toMatchObject({
      community: { at: said.updatedAt, slug: 'tour-d-europe', changed: false },
      local: null,
    });
  });

  it('says by what each quiz can be named, and makes no file while one cannot', async () => {
    const cases = {
      never: await quiz(),
      // From a host of this server, or the home page: known to no store.
      local: await quiz({ storeSource: 'local:01J' }),
      edited: await quiz({ storeSource: 'forge.example/bob/rivers' }),
      theirs: await quiz({ ownerId: bob, shared: true, ...published('cheeses') }),
    };
    changed.add(cases.edited);
    const { quizzes, community } = await service.report(
      await selection('All', ...Object.values(cases)),
      ann,
    );
    expect(community).toBeNull();
    expect(quizzes.map((q) => [q.own, q.store, q.changed, q.slug])).toEqual([
      [true, null, false, null],
      [true, null, false, null],
      [true, 'forge.example/bob/rivers', true, null],
      [false, null, false, null],
    ]);
    for (const [name, quizId] of Object.entries(cases))
      await expect(made(await selection(name, quizId))).rejects.toThrow(
        'publication.quiz_unpublished',
      );
    await expect(made(await selection('Empty'))).rejects.toThrow('publication.selection_empty');
  });

  it('a quiz changed here is named as its host says: the store’s, or theirs once published', async () => {
    const edited = await quiz({
      storeSource: 'forge.example/bob/rivers',
      ...published('my-rivers'),
    });
    changed.add(edited);
    const id = await selection('Mine', edited);
    expect((await made(id)).said.quizzes[0].quiz).toBe('./my-rivers');
    const store = await made(id, { fromStore: [edited] });
    expect(store.said).toMatchObject({
      quizzes: [{ quiz: 'forge.example/bob/rivers' }],
    });
  });

  it('another host’s quiz, as the store has it, is named by its id; two copies of one, once', async () => {
    const storeSource = 'forge.example/bob/rivers';
    const id = await selection(
      'Shared',
      await quiz({ ownerId: bob, shared: true, storeSource }),
      await quiz({ storeSource }),
    );
    expect((await made(id)).said.quizzes).toEqual([
      { quiz: storeSource, mode: 'auto', autoStart: true },
    ]);
  });

  it('is another version once it changed; its picture goes with it', async () => {
    const id = await selection('Tour', await quiz(published('ports')));
    const before = await prisma.selection.findUniqueOrThrow({ where: { id } });
    const first = await made(id, { preview: webp });
    expect(first.files).toEqual(['selection.json', 'README.md', 'preview.webp']);
    expect((await made(id)).said).toEqual(first.said);
    await prisma.selection.update({ where: { id }, data: { name: 'Grand tour' } });
    expect((await service.report(id, ann)).community).toMatchObject({ changed: true });
    // It keeps the short name it is known by.
    expect((await made(id)).said).toMatchObject({ revision: 2, slug: 'tour', name: 'Grand tour' });
    expect(before.revision).toBe(0);
    await service.forget(id, ann);
    expect((await service.report(id, ann)).community).toBeNull();
    expect((await made(id)).said).toMatchObject({ revision: 3, slug: 'tour' });
    await expect(service.forget(id, bob)).rejects.toThrow('selection.not_found');
  });

  it('two selections of one name get two short names; one of no letter gets one', async () => {
    const ports = await quiz(published('ports'));
    const slugs = [];
    for (const name of ['Tour', 'Tour', '海'])
      slugs.push((await made(await selection(name, ports))).said.slug);
    expect(slugs).toEqual(['tour', 'tour-2', 'selection']);
  });

  it('is its owner’s to publish, with a picture that is one', async () => {
    const id = await selection('Tour', await quiz(published('ports')));
    await expect(service.report(id, bob)).rejects.toThrow('selection.not_found');
    for (const preview of [Buffer.from('<svg/>'), Buffer.concat([webp, Buffer.alloc(500 * 1024)])])
      await expect(made(id, { preview })).rejects.toThrow('publication.preview');
  });

  describe('in this server’s store', () => {
    const user = () => ({ id: ann, displayName: 'Ann', oidcSubject: 'local:ann' });
    const publish = (id: string, over: object = {}) =>
      service.publishHere(id, user(), { fromStore: [], ...over });
    const complete = {
      status: 'ready',
      license: 'CC0-1.0',
      domain: 'geography',
      audience: 'everyone',
      difficulty: 'easy',
    };

    it('brings its owner’s quizzes with it, those not there yet, and names the others', async () => {
      entries
        .add('01THERE0000000000000000000')
        .add('01BOBS00000000000000000000')
        .add('01TAKEN0000000000000000000');
      const mine = await quiz(complete);
      const id = await selection(
        'Tour',
        mine,
        await quiz({ publicationId: '01THERE0000000000000000000' }),
        await quiz({ storeSource: 'forge.example/bob/rivers' }),
        await quiz({ ownerId: bob, shared: true, publicationId: '01BOBS00000000000000000000' }),
        await quiz({ storeSource: 'local:01TAKEN0000000000000000000' }),
      );
      expect((await service.report(id, ann)).quizzes.map((q) => q.here)).toEqual([
        null,
        '01THERE0000000000000000000',
        null,
        '01BOBS00000000000000000000',
        '01TAKEN0000000000000000000',
      ]);
      const { entryId, quizzesPublished } = await publish(id);
      expect(quizzesPublished).toBe(1);
      expect(share.mock.calls.map(([, quizId]) => quizId)).toEqual([mine]);
      const entry = here.get(entryId)!;
      expect(entry).toMatchObject({ name: 'Tour', author: { name: 'Ann' }, revision: 1 });
      expect(entry.quizzes.map((q) => q.id)).toEqual([
        expect.stringMatching(/^local:7Z/),
        'local:01THERE0000000000000000000',
        'forge.example/bob/rivers',
        'local:01BOBS00000000000000000000',
        'local:01TAKEN0000000000000000000',
      ]);
      expect((await service.report(id, ann)).local).toEqual({ entryId, changed: false });
    });

    it('publishes nothing at all while one of its quizzes cannot be', async () => {
      const ready = await quiz(complete);
      const draft = await quiz({ ...complete, status: 'draft' });
      const unsorted = await quiz({ ...complete, domain: null });
      const theirs = await quiz({ ownerId: bob, shared: true });
      const { quizzes } = await service.report(await selection('A', draft, unsorted, theirs), ann);
      expect(quizzes.map((q) => q.missing)).toEqual([['not_ready'], ['domain'], []]);
      for (const [other, code] of [
        [draft, 'store.not_ready'],
        [unsorted, 'store.details_required'],
        [theirs, 'publication.quiz_theirs'],
      ])
        await expect(publish(await selection('B', ready, other))).rejects.toThrow(code);
      await expect(publish(await selection('C'))).rejects.toThrow('publication.selection_empty');
      expect(share).not.toHaveBeenCalled();
      expect(here.size).toBe(0);
    });

    it('is the same entry published again, another version once it says something else', async () => {
      const id = await selection('Tour', await quiz({ storeSource: 'forge.example/bob/rivers' }));
      const { entryId } = await publish(id);
      const first = here.get(entryId)!;
      await publish(id);
      expect(here.get(entryId)).toEqual(first);
      await prisma.selection.update({ where: { id }, data: { name: 'Grand tour' } });
      expect((await service.report(id, ann)).local).toEqual({ entryId, changed: true });
      await publish(id);
      expect(here.get(entryId)).toMatchObject({ revision: 2, name: 'Grand tour' });
      await prisma.selection.update({ where: { id }, data: { language: 'mul' } });
      expect((await service.report(id, ann)).local).toEqual({ entryId, changed: true });
      await publish(id);
      expect(here.get(entryId)).toMatchObject({ revision: 3, language: 'mul' });
      // Withdrawn then published again, its number goes on: the copies taken see a newer one.
      here.clear();
      expect((await service.report(id, ann)).local).toBeNull();
      expect((await publish(id)).entryId).toBe(entryId);
      expect(here.get(entryId)!.revision).toBe(4);
    });

    it('of a quiz changed here, names the store’s when asked, else publishes its owner’s', async () => {
      const edited = await quiz({ ...complete, storeSource: 'forge.example/bob/rivers' });
      const copy = await quiz({ ...complete, storeSource: 'local:01TAKEN0000000000000000000' });
      entries.add('01TAKEN0000000000000000000');
      changed.add(edited).add(copy);
      const id = await selection('Mine', edited, copy);
      const { entryId } = await publish(id, { fromStore: [edited] });
      expect(here.get(entryId)!.quizzes[0].id).toBe('forge.example/bob/rivers');
      expect(share.mock.calls.map(([, quizId]) => quizId)).toEqual([copy]);
      await publish(id);
      expect(share.mock.calls.at(-1)![1]).toBe(edited);
    });
  });
});
