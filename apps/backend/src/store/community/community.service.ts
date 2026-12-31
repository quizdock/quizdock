import {
  OFFICIAL_AUTHOR,
  audienceOf,
  difficultyOf,
  domainOf,
  sniffMedia,
  type SniffResult,
} from '@quiz-dock/contracts';
import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  HttpException,
} from '@nestjs/common';
import { z } from 'zod';
import { strFromU8 } from 'fflate';
import { QuizPortableService } from '../../quizzes/portable/quiz-portable.service';
import { publicationMaxBytes } from '../../quizzes/portable/quiz-publication.service';
import { BUNDLE_VERSION } from '../../quizzes/portable/quiz-bundle.schema';
import {
  collectMediaPaths,
  fromBundle,
  type ItemsBundle,
} from '../../quizzes/portable/quiz-bundle';
import { parseBundle } from '../../quizzes/portable/step-bundle';
import { readArchive, archiveLimits } from '../../quizzes/portable/bundle-archive';
import { communityHosts, communityPrivateHosts, communityRegistries } from './community-config';
import { repositoryAt } from './store-address';
import {
  formerAddress,
  type Kind,
  maybeFormer,
  officialAddress,
  repositoryFrom,
} from './former-address';
import { allowedArtifactUrl, allowedUrl, sourceBase, downloadStore } from './safe-download';
import { templateSteps } from '../store-preview';
import {
  CommunityCatalogueDto,
  CommunityPreviewDto,
  communityEntrySchema,
  communitySelectionSchema,
} from './community.dto';
import { SELECTION_ITEMS_MAX } from '../../selections/selection-access';

const short = z.string().min(1).max(200);
/** An HTTPS address; plain HTTP too on a host the operator declared private. */
const https = z
  .string()
  .max(2048)
  .url()
  .refine((v) => {
    const url = new URL(v);
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && communityPrivateHosts().has(url.hostname.toLowerCase()))
    );
  });
const identity = z.object({ host: short, vendor: short });
const registrySchema = z.object({
  format: z.literal('quizdock/registry'),
  version: z.literal(1),
  sources: z.array(identity.extend({ index: https })).max(100),
  // Where a user reports a quiz: the store's own issue tracker, never a source's.
  reports: https.nullish(),
  // The quizzes the store took down, without removing their source.
  takedowns: https.nullish(),
  // Its likes counter (SPECIFICATIONS-STORE-LIKES), and where the totals are read when not from it.
  likes: https.nullish(),
  likesTotals: https.nullish(),
});
const totalsSchema = z.object({
  format: z.literal('quizdock/likes'),
  version: z.literal(1),
  generatedAt: z.string().datetime(),
  quizzes: z.record(z.string().max(600), z.number().int().min(1).max(1_000_000_000)),
});
/** A store's likes counter: where a like is sent, and what it had counted when last read. */
export interface LikesCounter {
  url: string;
  registry: string;
  totals: Record<string, number>;
  countedAt: Date | null;
}
/**
 * A store's takedowns: a quiz by its address, every version, or one version by its sha256,
 * so the author's fixed version comes back by itself.
 */
const takedownsSchema = z.object({
  format: z.literal('quizdock/takedowns'),
  version: z.literal(1),
  quizzes: z
    .array(
      z.object({
        /** The former address, which older servers read. */
        id: z.string().max(600),
        address: z.string().max(600).nullish(),
        sha256: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .nullish(),
      }),
    )
    .max(10_000),
});
type Takedowns = z.infer<typeof takedownsSchema>['quizzes'];
/** `sure`: the address is the registry's word. Else its author wrote a part of it: the former one counts too. */
const takenDown = (
  takedowns: Takedowns,
  { id, former, sure }: { id: string; former: string; sure: boolean },
  sha256: string,
) =>
  takedowns.some(
    (t) =>
      (t.address && sure
        ? t.address === id
        : [t.address, t.id].some((a) => a === id || a === former)) &&
      (!t.sha256 || t.sha256 === sha256),
  );
const indexSchema = z.object({
  format: z.literal('quizdock/index'),
  version: z.literal(1),
  // Null as absent: the store's CLI writes null for the ones it was not given.
  source: identity.extend({
    repository: z
      .string()
      .max(200)
      .regex(/^[\w.-]+$/)
      .nullish(),
    homepage: https.nullish(),
    issues: https.nullish(),
  }),
  // Absent from an older index. Read one by one: one this server cannot read is left out alone.
  selections: z.array(z.unknown()).nullish(),
  quizzes: z
    .array(
      z.object({
        id: z.string().max(600),
        slug: short.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        url: https,
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        size: z.number().int().positive(),
        // Any version: one this instance cannot read yet is left out alone, not its source.
        // 0 for a quiz written by hand without one.
        bundleVersion: z.number().int().min(0),
        // Which publication of it, when its index says it: comparable with a shipped quiz's own.
        revision: z.number().int().min(0).nullish(),
        title: short,
        description: z.string().max(4000).nullable().optional(),
        language: short,
        tags: z.array(short).max(20),
        // Absent from an older index; a value this instance does not know says so little.
        domain: short.nullish(),
        audience: short.nullish(),
        difficulty: short.nullish(),
        license: z.enum(['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0']),
        questionCount: z.number().int().min(0).max(500),
        // Optional in a bundle: the store's action writes null for a quiz without one.
        updatedAt: z.string().datetime().nullable().optional(),
        // The picture its author published beside the zip; absent from an older index.
        preview: https.nullish(),
        // Its folder on the author's forge, when it is not where its short name says.
        page: https.nullish(),
      }),
    )
    .max(500),
});
/** An address of a store: a quiz of another server's hosts (`local:…`) is nobody's here. */
export const STORE_ADDRESS_RE = /^[^/:\s]+(:\d+)?(\/[^/\s]+){2,}$/;
const storeAddress = z.string().max(600).regex(STORE_ADDRESS_RE);
/** A selection of an index, whole: its quizzes by their addresses (SPECIFICATIONS-STORE-SELECTIONS §2). */
const indexSelectionSchema = z.object({
  id: z.string().max(600),
  slug: short.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  revision: z.number().int().min(0).nullish(),
  updatedAt: z.string().datetime().nullish(),
  preview: https.nullish(),
  page: https.nullish(),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(2000).nullish(),
  language: short,
  quizzes: z
    .array(
      z.object({
        id: storeAddress,
        address: storeAddress.nullish(),
        mode: z.enum(['manual', 'auto']),
        autoStart: z.boolean(),
      }),
    )
    .min(1)
    .max(SELECTION_ITEMS_MAX)
    .transform((lines) =>
      lines.map(({ address, ...line }) => ({ ...line, id: address ?? line.id })),
    )
    .refine((lines) => new Set(lines.map((l) => l.id)).size === lines.length),
});
/**
 * Where a quiz or a selection is read, on GitHub: the folder its author unzipped, which QuizDock
 * named after its short name. Its index may say another, for one sorted or renamed, in the
 * collection only: it does not lead elsewhere. On another forge, whose addresses are its own, the
 * collection.
 */
export function pageOf(
  homepage: string | null | undefined,
  folder: string,
  said: string | null | undefined,
): string | null {
  if (!homepage) return null;
  const home = new URL(homepage).href.replace(/\/$/, '');
  if (said && new URL(said).href.startsWith(`${home}/`)) return said;
  return new URL(home).host === 'github.com' ? `${home}/tree/HEAD/${folder}` : home;
}
const MAX_SELECTIONS = 200;
/** How long a list of what a host has waits for stores never read yet. */
const FIRST_READ_MS = 2_000;
/** What an entry holds that the catalogue does not say: where its picture is read. */
interface Pictured {
  preview: string | null;
  base: URL;
  /** Its former address, and its source's place in the stores: the first one's holds it. */
  former: string;
  rank: number;
}
type SelectionEntry = CommunityCatalogueDto['selections'][number] & Pictured;
type Entry = CommunityCatalogueDto['entries'][number] &
  Pictured & { url: string; sha256: string; counter: LikesCounter | null };
/** Where a quiz's likes are counted. */
export interface Counted {
  counter: LikesCounter;
  quizId: string;
  former: string;
}
/** The former addresses, each the first source's that had it. */
function byFormer(known: Map<string, Pictured & { id: string }>): Map<string, string> {
  const inOrder = [...known.values()].sort((a, b) => b.rank - a.rank);
  return new Map(inOrder.map(({ former, id }) => [former, id]));
}
interface LoadedBundle {
  bytes: Buffer;
  /** The manifest as written, for the preview, which reads it as an import does. */
  manifest: unknown;
  bundle: ItemsBundle;
  files: Record<string, Uint8Array>;
  mediaTypes: Map<string, Extract<SniffResult, { ok: true }>>;
}
const BUNDLE_CACHE_MS = 5 * 60_000;
const BUNDLE_CACHE_BYTES = 128 * 1024 * 1024;
const BUNDLE_CACHE_ENTRIES = 4;
/** A quiz's picture: the store's own limit, kept a while, a few read at once. */
const PICTURE_MAX_BYTES = 500 * 1024;
const PICTURE_TYPES = ['image/webp', 'image/png'];
interface Picture {
  bytes: Buffer;
  mime: string;
}
/** A picture outside its source's directory is no picture; what it pictures stays. */
function pictureIn(base: URL, url: string | null | undefined): string | null {
  try {
    return url ? allowedArtifactUrl(url, base).href : null;
  } catch {
    return null;
  }
}
const PICTURE_CACHE_MS = 10 * 60_000;
const PICTURE_CACHE_ENTRIES = 100;
const PICTURE_DOWNLOADS = 4;
const PICTURE_WAITING = 200;

@Injectable()
export class CommunityService {
  private readonly logger = new Logger(CommunityService.name);
  private snapshot: {
    expires: number;
    catalogue: CommunityCatalogueDto;
    entries: Map<string, Entry>;
    selections: Map<string, SelectionEntry>;
    /** The addresses, by the former ones. */
    former: Record<Kind, Map<string, string>>;
  } | null = null;
  private downloads = 0;
  private readonly bundles = new Map<
    string,
    { expires: number; cost: number; value: LoadedBundle }
  >();
  private readonly pendingBundles = new Map<string, Promise<LoadedBundle>>();
  private readonly pictures = new Map<string, { expires: number; value: Picture }>();
  private readonly pendingPictures = new Map<string, Promise<Picture>>();
  private pictureSlots = PICTURE_DOWNLOADS;
  private readonly pictureWaiters: (() => void)[] = [];
  private pending: Promise<CommunityCatalogueDto> | null = null;
  /** The wait for the reading under way, shared: once over, nobody waits for that one again. */
  private waited: { on: Promise<CommunityCatalogueDto> | null; until: Promise<unknown> } | null =
    null;
  constructor(private readonly portable: QuizPortableService) {}

  async list(): Promise<CommunityCatalogueDto> {
    if (!communityRegistries().length)
      return { enabled: false, entries: [], selections: [], unavailable: [] };
    if (this.snapshot && this.snapshot.expires > Date.now()) return this.snapshot.catalogue;
    if (this.pending) return this.pending;
    this.pending = this.load();
    try {
      return await this.pending;
    } finally {
      this.pending = null;
    }
  }
  private async load(): Promise<CommunityCatalogueDto> {
    const entries = new Map<string, Entry>();
    const selections = new Map<string, SelectionEntry>();
    const unavailable: string[] = [];
    let ranks = 0;
    const hosts = communityHosts();
    const privateHosts = communityPrivateHosts();
    const deadline = Date.now() + 25_000;
    const fetchIndex = (url: string, maxBytes: number) =>
      downloadStore(
        url,
        hosts,
        maxBytes,
        Math.max(0, deadline - Date.now()),
        undefined,
        privateHosts,
      );
    for (const registry of communityRegistries()) {
      try {
        const read = registrySchema.parse(
          JSON.parse((await fetchIndex(registry, 1024 * 1024)).toString('utf8')),
        );
        /** An entry's key here, and where to report it. */
        const listed = (
          from: string,
          what: string,
          { id, sha256 }: { id: string; sha256: string },
        ) => {
          const key = createHash('sha256').update(`${registry}\n${from}\n${id}`).digest('hex');
          if (!read.reports) return { key, reportUrl: null };
          const report = new URL(read.reports);
          report.pathname = report.pathname.replace(/\/$/, '') + '/new';
          report.searchParams.set('title', `Report: ${id}`);
          report.searchParams.set(
            'body',
            `${what}: ${id}\nSource: ${from}\nRegistry: ${registry}\nSHA256: ${sha256}\n\nDescribe the error or takedown request:`,
          );
          return { key, reportUrl: report.href };
        };
        const sources = read.sources;
        // Unreadable takedowns leave the store open: the failure is logged, never shown.
        let takedowns: Takedowns = [];
        if (read.takedowns) {
          try {
            takedowns = takedownsSchema.parse(
              JSON.parse((await fetchIndex(read.takedowns, 2 * 1024 * 1024)).toString('utf8')),
            ).quizzes;
          } catch (error) {
            this.logger.warn(
              `Takedowns unreadable for ${registry}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
        const counter = await this.counterOf(registry, read, fetchIndex);
        const queue = [...sources];
        const first = ranks;
        ranks += sources.length;
        await Promise.all(
          Array.from({ length: Math.min(4, sources.length) }, async () => {
            let source: (typeof sources)[number] | undefined;
            while ((source = queue.shift())) {
              try {
                const index = indexSchema.parse(
                  JSON.parse((await fetchIndex(source.index, 2 * 1024 * 1024)).toString('utf8')),
                );
                if (index.source.host !== source.host || index.source.vendor !== source.vendor)
                  throw new Error('Source mismatch');
                const rank = first + sources.indexOf(source);
                // The registry's address first, which the source's author does not write; an index
                // served as plain files has its own word alone.
                const registered = repositoryAt(source, source.index);
                const sure = registered !== null;
                const repository =
                  registered ??
                  index.source.repository ??
                  repositoryFrom(source, index.source.homepage);
                const collection = [source.host, source.vendor, repository]
                  .filter(Boolean)
                  .join('/');
                const addressIn = (kind: Kind, slug: string) => {
                  const said = `${collection}/${kind === 'selection' ? 'selections/' : ''}${slug}`;
                  return officialAddress(said, kind) ?? said;
                };
                for (const quiz of index.quizzes) {
                  const id = addressIn('quiz', quiz.slug);
                  const former = formerAddress(source, 'quiz', quiz.slug);
                  if (
                    quiz.id !== former ||
                    quiz.size > publicationMaxBytes() ||
                    quiz.bundleVersion > BUNDLE_VERSION ||
                    takenDown(takedowns, { id, former, sure }, quiz.sha256)
                  )
                    continue;
                  const base = sourceBase(source.index);
                  allowedArtifactUrl(quiz.url, base);
                  const preview = pictureIn(base, quiz.preview);
                  const { key, reportUrl } = listed(source.index, 'Quiz', { ...quiz, id });
                  if (entries.size >= 5000) throw new Error('Catalogue limit');
                  entries.set(key, {
                    key,
                    id,
                    former,
                    rank,
                    title: quiz.title,
                    description: quiz.description ?? null,
                    language: quiz.language,
                    tags: quiz.tags,
                    domain: domainOf(quiz.domain),
                    audience: audienceOf(quiz.audience),
                    difficulty: difficultyOf(quiz.difficulty),
                    license: quiz.license,
                    questionCount: quiz.questionCount,
                    author: source.vendor,
                    registry,
                    source: source.index,
                    homepage: index.source.homepage ?? null,
                    page: pageOf(index.source.homepage, `quizzes/${quiz.slug}.quizdock`, quiz.page),
                    download: quiz.url,
                    reportUrl,
                    updatedAt: quiz.updatedAt ?? null,
                    size: quiz.size,
                    version: quiz.sha256,
                    revision: quiz.revision ?? null,
                    picture: preview !== null,
                    // Each host's own view of them: `LikesService`.
                    likes: null,
                    preview,
                    counter,
                    url: quiz.url,
                    sha256: quiz.sha256,
                    base,
                  });
                }
                for (const said of (index.selections ?? []).slice(0, MAX_SELECTIONS)) {
                  const { data: selection } = indexSelectionSchema.safeParse(said);
                  if (!selection) continue;
                  const id = addressIn('selection', selection.slug);
                  const former = formerAddress(source, 'selection', selection.slug);
                  if (
                    selection.id !== former ||
                    takenDown(takedowns, { id, former, sure }, selection.sha256)
                  )
                    continue;
                  const { key, reportUrl } = listed(source.index, 'Selection', {
                    ...selection,
                    id,
                  });
                  const base = sourceBase(source.index);
                  const preview = pictureIn(base, selection.preview);
                  selections.set(key, {
                    key,
                    id,
                    former,
                    rank,
                    name: selection.name,
                    description: selection.description ?? null,
                    language: selection.language,
                    author: source.vendor,
                    source: source.index,
                    page: pageOf(
                      index.source.homepage,
                      `selections/${selection.slug}.quizdock-selection`,
                      selection.page,
                    ),
                    reportUrl,
                    updatedAt: selection.updatedAt ?? null,
                    version: selection.sha256,
                    revision: selection.revision ?? null,
                    picture: preview !== null,
                    quizzes: selection.quizzes,
                    preview,
                    base,
                  });
                }
              } catch {
                unavailable.push(source.index);
              }
            }
          }),
        );
      } catch {
        unavailable.push(registry);
      }
    }
    const former = { quiz: byFormer(entries), selection: byFormer(selections) };
    for (const selection of selections.values()) {
      const lines = selection.quizzes.map((line) => ({
        ...line,
        id: officialAddress(line.id, 'quiz') ?? former.quiz.get(line.id) ?? line.id,
      }));
      // Named by both its addresses, a quiz is one line: its first.
      selection.quizzes = lines.filter((l, i) => lines.findIndex((o) => o.id === l.id) === i);
    }
    const catalogue = {
      enabled: true,
      entries: [...entries.values()].map((entry) => communityEntrySchema.parse(entry)),
      selections: [...selections.values()].map((s) => communitySelectionSchema.parse(s)),
      unavailable,
    };
    this.snapshot = { expires: Date.now() + 60_000, catalogue, entries, selections, former };
    return catalogue;
  }
  /** The store's likes counter, when it names one this server may reach; its totals, when they read. */
  private async counterOf(
    registry: string,
    read: z.infer<typeof registrySchema>,
    fetchIndex: (url: string, maxBytes: number) => Promise<Buffer>,
  ): Promise<LikesCounter | null> {
    if (!read.likes) return null;
    const url = read.likes.replace(/\/$/, '');
    try {
      allowedUrl(url, communityHosts(), communityPrivateHosts());
    } catch {
      this.logger.warn(`No likes for ${registry}: ${url} is not in QUIZ_STORE_HOSTS`);
      return null;
    }
    try {
      const { quizzes, generatedAt } = totalsSchema.parse(
        JSON.parse(
          (await fetchIndex(read.likesTotals ?? `${url}/likes.json`, 1024 * 1024)).toString('utf8'),
        ),
      );
      return { url, registry, totals: quizzes, countedAt: new Date(generatedAt) };
    } catch (error) {
      // The hearts stay, without their numbers.
      this.logger.warn(
        `Likes unreadable for ${registry}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { url, registry, totals: {}, countedAt: null };
    }
  }
  /** The counter of a quiz's store and the quiz's address there; null without a counter. */
  async counterFor(key: string): Promise<Counted | null> {
    return this.countedOf(await this.entry(key));
  }
  /** The counters of the entries listed, by key. */
  counters(): Map<string, Counted> {
    const found = new Map<string, Counted>();
    for (const [key, entry] of this.snapshot?.entries ?? []) {
      const counted = this.countedOf(entry);
      if (counted) found.set(key, counted);
    }
    return found;
  }
  /** Of two quizzes with one former address, the likes kept under it are the first source's. */
  private countedOf({ counter, id, former }: Entry): Counted | null {
    const holds = this.snapshot?.former.quiz.get(former) === id;
    return counter && { counter, quizId: id, former: holds ? former : id };
  }
  /**
   * The address of a quiz or a selection, for one kept in its former form; any other as it is.
   * The stores are looked at only for one that may be former and is not the project's: as last read,
   * and for a first reading no longer than `FIRST_READ_MS`, unless `sure` waits for their answer.
   */
  async addressOf(address: string, kind: Kind, sure = false): Promise<string> {
    const official = officialAddress(address, kind);
    if (official) return official;
    if (!STORE_ADDRESS_RE.test(address) || !maybeFormer(address, kind)) return address;
    if (!communityRegistries().length) return address;
    if (sure) await this.list();
    else await this.firstRead();
    return this.snapshot?.former[kind].get(address) ?? address;
  }
  /** Has the stores read, without holding up what only shows them; one wait for all who ask meanwhile. */
  private firstRead(): Promise<unknown> {
    const reading = this.list().catch(() => null);
    if (this.snapshot) return Promise.resolve();
    if (this.pending && this.waited?.on === this.pending) return this.waited.until;
    let timer: NodeJS.Timeout;
    const late = new Promise<void>((done) => {
      timer = setTimeout(done, FIRST_READ_MS);
    });
    const until = Promise.race([reading, late]).finally(() => clearTimeout(timer));
    this.waited = { on: this.pending, until };
    return until;
  }
  /**
   * A quiz by its address: its entry's key and its number; null when no store has it, or none is read.
   * An index says itself whose it is: `official` when it is in the QuizDock project's own
   * collection, which comes first for the project's quizzes (as `catalogueOf` shows them).
   */
  async find(
    quizId: string,
  ): Promise<{ key: string; revision: number | null; official: boolean } | null> {
    if (!communityRegistries().length) return null;
    await this.list();
    const found = [...(this.snapshot?.entries.values() ?? [])]
      .filter(({ id }) => id === quizId)
      .map(({ key, revision, source }) => ({
        key,
        revision,
        official: new URL(source).href.startsWith(`https://${OFFICIAL_AUTHOR}/`),
      }));
    return found.find(({ official }) => official) ?? found[0] ?? null;
  }
  private async entry(key: string): Promise<Entry> {
    if (!communityRegistries().length) throw new NotFoundException('community.disabled');
    await this.list();
    const entry = this.snapshot?.entries.get(key);
    if (!entry) throw new NotFoundException('store.entry_not_found');
    return entry;
  }
  private async loadBundle(entry: Entry): Promise<LoadedBundle> {
    try {
      const bytes = await downloadStore(
        entry.url,
        communityHosts(),
        Math.min(entry.size, publicationMaxBytes()),
        15_000,
        entry.base,
        communityPrivateHosts(),
      );
      if (
        bytes.length !== entry.size ||
        createHash('sha256').update(bytes).digest('hex') !== entry.sha256
      )
        throw new Error('Checksum mismatch');
      const files = readArchive(bytes, (n) => n === 'quiz.json' || /^media\/[^/]+$/.test(n), {
        ...archiveLimits(publicationMaxBytes()),
        maxCompressionRatio: 1000,
      });
      if (!files['quiz.json']) throw new Error('No manifest');
      // Read as the ordinary import reads it, whatever the version, steps included.
      const manifest: unknown = JSON.parse(strFromU8(files['quiz.json']));
      const parsed = parseBundle(manifest);
      if (!parsed.success) throw new Error('Invalid manifest');
      const bundle = parsed.data;
      if (
        bundle.quiz.title !== entry.title ||
        bundle.quiz.language !== entry.language ||
        bundle.quiz.license !== entry.license ||
        bundle.items.filter((item) => item.kind === 'question').length !== entry.questionCount
      )
        throw new Error('Index metadata mismatch');
      const mediaTypes: LoadedBundle['mediaTypes'] = new Map();
      for (const path of collectMediaPaths(bundle)) {
        if (!files[path]) throw new Error('Missing media');
        const sniffed = sniffMedia(files[path]);
        if (!sniffed.ok) throw new Error('Unsupported media');
        mediaTypes.set(path, sniffed);
      }
      fromBundle(
        bundle,
        () => '01ARZ3NDEKTSV4RRFFQ69G5FAV',
        (path) => mediaTypes.get(path)?.kind ?? 'image',
      );
      return { bytes, manifest, bundle, files, mediaTypes };
    } catch {
      throw new BadRequestException('community.download_failed');
    }
  }
  private async download(entry: Entry): Promise<LoadedBundle> {
    const cacheKey = `${entry.source}\n${entry.url}\n${entry.sha256}\n${entry.size}`;
    const now = Date.now();
    for (const [key, cached] of this.bundles) if (cached.expires <= now) this.bundles.delete(key);
    const cached = this.bundles.get(cacheKey);
    if (cached) {
      this.bundles.delete(cacheKey);
      this.bundles.set(cacheKey, cached);
      return cached.value;
    }
    const pending = this.pendingBundles.get(cacheKey);
    if (pending) return pending;
    if (this.downloads >= 4) throw new HttpException('community.busy', 429);
    this.downloads++;
    const work = this.loadBundle(entry).then((value) => {
      const cost =
        value.bytes.length + Object.values(value.files).reduce((n, b) => n + b.length, 0);
      if (cost > BUNDLE_CACHE_BYTES) throw new BadRequestException('community.download_failed');
      let total = [...this.bundles.values()].reduce((n, b) => n + b.cost, 0);
      while (
        this.bundles.size &&
        (this.bundles.size >= BUNDLE_CACHE_ENTRIES || total + cost > BUNDLE_CACHE_BYTES)
      ) {
        const oldest = this.bundles.keys().next().value!;
        total -= this.bundles.get(oldest)!.cost;
        this.bundles.delete(oldest);
      }
      this.bundles.set(cacheKey, { expires: Date.now() + BUNDLE_CACHE_MS, cost, value });
      return value;
    });
    this.pendingBundles.set(cacheKey, work);
    try {
      return await work;
    } finally {
      this.pendingBundles.delete(cacheKey);
      this.downloads--;
    }
  }
  async take(ownerId: string, key: string, another = false) {
    const entry = await this.entry(key);
    const { bytes } = await this.download(entry);
    return this.portable.importBundle(
      ownerId,
      { buffer: bytes, mimetype: 'application/zip' },
      {
        ready: true,
        store: { source: entry.id, version: entry.sha256, revision: entry.revision },
        another,
      },
    );
  }
  async preview(key: string): Promise<CommunityPreviewDto> {
    const entry = await this.entry(key);
    const { manifest, bundle, mediaTypes } = await this.download(entry);
    const urlOf = (path: string) =>
      mediaTypes.has(path)
        ? `/api/v1/community-store/${key}/media/${encodeURIComponent(path.slice(6))}`
        : null;
    const steps = templateSteps(manifest, key, urlOf);
    return {
      ...communityEntrySchema.parse(entry),
      ...steps,
      coverUrl: bundle.quiz.cover ? urlOf(bundle.quiz.cover) : null,
      slideCount: steps.slides.length,
    };
  }
  /** The selection of this key, as its store says it. */
  async selection(key: string): Promise<SelectionEntry> {
    await this.list();
    const found = this.snapshot?.selections.get(key);
    if (!found) throw new NotFoundException('store.selection_not_found');
    return found;
  }
  /** The picture the author of a quiz or of a selection published, read through this server: a browser never contacts the store. */
  async readPicture(key: string): Promise<Picture> {
    await this.list();
    const entry: Pictured = this.snapshot?.selections.get(key) ?? (await this.entry(key));
    if (!entry.preview) throw new NotFoundException('store.entry_not_found');
    const url = entry.preview;
    const now = Date.now();
    for (const [k, cached] of this.pictures) if (cached.expires <= now) this.pictures.delete(k);
    const cached = this.pictures.get(url);
    if (cached) return cached.value;
    const pending = this.pendingPictures.get(url);
    if (pending) return pending;
    const work = this.pictureSlot(async () => {
      let bytes: Buffer;
      try {
        bytes = await downloadStore(
          url,
          communityHosts(),
          PICTURE_MAX_BYTES,
          10_000,
          entry.base,
          communityPrivateHosts(),
        );
      } catch {
        throw new NotFoundException('store.entry_not_found');
      }
      const sniffed = sniffMedia(bytes, 'image');
      if (!sniffed.ok || !PICTURE_TYPES.includes(sniffed.mime))
        throw new NotFoundException('store.entry_not_found');
      const value = { bytes, mime: sniffed.mime };
      if (this.pictures.size >= PICTURE_CACHE_ENTRIES)
        this.pictures.delete(this.pictures.keys().next().value!);
      this.pictures.set(url, { expires: Date.now() + PICTURE_CACHE_MS, value });
      return value;
    });
    this.pendingPictures.set(url, work);
    try {
      return await work;
    } finally {
      this.pendingPictures.delete(url);
    }
  }
  /** A page of cards asks for its pictures together: they wait their turn rather than being refused. */
  private async pictureSlot<T>(work: () => Promise<T>): Promise<T> {
    if (this.pictureSlots > 0) this.pictureSlots--;
    else {
      if (this.pictureWaiters.length >= PICTURE_WAITING)
        throw new HttpException('community.busy', 429);
      await new Promise<void>((resolve) => this.pictureWaiters.push(resolve));
    }
    try {
      return await work();
    } finally {
      const next = this.pictureWaiters.shift();
      if (next) next();
      else this.pictureSlots++;
    }
  }
  async readMedia(key: string, name: string): Promise<{ bytes: Buffer; mime: string }> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(name))
      throw new NotFoundException('store.entry_not_found');
    const loaded = await this.download(await this.entry(key));
    const path = `media/${name}`;
    const type = loaded.mediaTypes.get(path);
    if (!type || !loaded.files[path]) throw new NotFoundException('store.entry_not_found');
    return { bytes: Buffer.from(loaded.files[path]), mime: type.mime };
  }
}
