import { strFromU8, unzipSync } from 'fflate';
import { PrismaService } from '../prisma/prisma.service';
import type { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { SelectionPublicationService } from './selection-publication.service';

/** A selection made a file for a collection, on the test database (SPECIFICATIONS-STORE-SELECTIONS §6). */
describe('Publishing a selection (integration)', () => {
  let prisma: PrismaService;
  let service: SelectionPublicationService;
  let ann: string;
  let bob: string;
  /** The installed quizzes their host changed. */
  const changed = new Set<string>();
  const stamp = Date.now();
  const webp = Buffer.from(
    'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
    'base64',
  );

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    service = new SelectionPublicationService(prisma, {
      isUntouched: async ({ id }: { id: string }) => !changed.has(id),
    } as unknown as QuizPortableService);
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
      language: 'en',
      fromStore: [],
      ...over,
    });
    const files = unzipSync(new Uint8Array(zip));
    return {
      filename,
      files: Object.keys(files),
      said: JSON.parse(strFromU8(files['selection.json'])),
    };
  };

  it('names a quiz of the store by its id, one’s own by its short name, in order and at its pace', async () => {
    const id = await selection(
      'Tour d’Europe',
      await quiz(published('ports')),
      await quiz({ storeSource: 'forge.example/bob/rivers' }),
    );
    const { filename, files, said } = await made(id);
    expect(filename).toBe('tour-d-europe.quizdock-selection.zip');
    expect(files).toEqual(['selection.json']);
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
    expect((await service.report(id, ann)).publishedAt).toBe(said.updatedAt);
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
    const { quizzes, publishedAt } = await service.report(
      await selection('All', ...Object.values(cases)),
      ann,
    );
    expect(publishedAt).toBeNull();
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
      revision: 2,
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

  it('is another version only when it says something else, its picture included', async () => {
    const id = await selection('Tour', await quiz(published('ports')));
    const before = await prisma.selection.findUniqueOrThrow({ where: { id } });
    const first = await made(id);
    expect((await made(id)).said).toEqual(first.said);
    const pictured = await made(id, { preview: webp });
    expect(pictured.files).toEqual(['selection.json', 'preview.webp']);
    expect(pictured.said.revision).toBe(2);
    await prisma.selection.update({ where: { id }, data: { name: 'Grand tour' } });
    const renamed = await made(id, { preview: webp });
    // It keeps the short name it is known by.
    expect(renamed.said).toMatchObject({ revision: 3, slug: 'tour', name: 'Grand tour' });
    expect(before.revision).toBe(0);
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
});
