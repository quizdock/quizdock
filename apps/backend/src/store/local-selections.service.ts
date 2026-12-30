import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SETTINGS } from '@quiz-dock/contracts';
import { settings } from '../admin/settings/settings.service';
import { isManager, type RoleSet } from '../auth/roles';
import { isDemoMode } from '../demo/demo.config';
import { CommunityService } from './community/community.service';
import type { LocalSelection } from './dto/store-selection.dto';

/** A selection of this server's store, as its file holds it: what an index says of one, and its author. */
export interface LocalSelectionEntry {
  /** A ULID: names the entry and its picture. */
  id: string;
  name: string;
  description: string | null;
  language: string;
  author: { name: string; subject: string };
  revision: number;
  /** SHA-256 of what it says. */
  sha256: string;
  /** What the selection was then: whether it changed since. */
  fingerprint: string;
  sharedAt: string;
  picture: boolean;
  /** By their addresses in the community store, or `local:<id>` here. */
  quizzes: { id: string; mode: 'manual' | 'auto'; autoStart: boolean }[];
}

const FILE = 'selections.json';
const PICTURES = 'selections';
const ID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * The selections the hosts here published (SPECIFICATIONS-STORE-SELECTIONS §3), beside the quizzes'
 * `index.json` and in a file of their own: a release from before, which writes that index whole,
 * leaves them be. As for the quizzes, the folder is the state.
 */
@Injectable()
export class LocalSelectionsService {
  private readonly log = new Logger(LocalSelectionsService.name);
  private readonly dir = settings.path(SETTINGS.STORE_DIR);
  /** The last change of the file, which the next one waits for. */
  private writes: Promise<unknown> = Promise.resolve();

  constructor(private readonly community: CommunityService) {}

  /** Whether a key names one of them: a community store's is a hash. */
  holds(key: string): boolean {
    return ID_RE.test(key);
  }

  /** As the community store's are listed, newest first. */
  async list(subject: string): Promise<LocalSelection[]> {
    const entries = await this.entries();
    return Promise.all(
      [...entries]
        .sort((a, b) => b.sharedAt.localeCompare(a.sharedAt))
        .map(async (entry) => ({
          ...(await this.shownOf(entry)),
          own: entry.author.subject === subject,
        })),
    );
  }

  async find(id: string): Promise<LocalSelectionEntry | undefined> {
    return (await this.entries()).find((entry) => entry.id === id);
  }

  async selection(key: string): Promise<Omit<LocalSelection, 'own'>> {
    const entry = await this.find(key);
    if (!entry) throw new NotFoundException('store.selection_not_found');
    return this.shownOf(entry);
  }

  private async shownOf(entry: LocalSelectionEntry): Promise<Omit<LocalSelection, 'own'>> {
    const quizzes = entry.quizzes.map(async (line) => ({
      ...line,
      id: await this.community.addressOf(line.id, 'quiz'),
    }));
    return { ...shownOf(entry), quizzes: await Promise.all(quizzes) };
  }

  async readPicture(key: string): Promise<{ bytes: Buffer; mime: string }> {
    const bytes = await readFile(this.pictureOf(key)).catch(() => null);
    if (!bytes) throw new NotFoundException('store.selection_not_found');
    return { bytes, mime: 'image/webp' };
  }

  /** Puts it in, or in the place of the one it was. */
  async put(entry: LocalSelectionEntry, picture?: Buffer): Promise<void> {
    refuseOnDemo();
    const file = this.pictureOf(entry.id);
    if (picture) {
      await mkdir(join(this.dir, PICTURES), { recursive: true });
      await writeFile(file, picture);
    } else await rm(file, { force: true });
    await this.change((entries) => [...entries.filter((e) => e.id !== entry.id), entry]);
    this.log.log(`Selection shared: ${entry.name} (${entry.id}, revision ${entry.revision})`);
  }

  /** Its author, or an `admin` for any of them (RG-14). Its quizzes stay, and the copies already taken. */
  async withdraw(user: { oidcSubject: string; roles: RoleSet }, id: string): Promise<void> {
    refuseOnDemo();
    const entry = await this.find(id);
    if (!entry) throw new NotFoundException('store.selection_not_found');
    if (entry.author.subject !== user.oidcSubject && !isManager(user.roles))
      throw new ForbiddenException('store.not_yours');
    await this.change((entries) => entries.filter((e) => e.id !== id));
    await rm(this.pictureOf(id), { force: true });
    this.log.log(`Selection withdrawn: ${entry.name} (${id})`);
  }

  private pictureOf(id: string): string {
    if (!ID_RE.test(id)) throw new BadRequestException('store.invalid_id');
    return join(this.dir, PICTURES, `${id}.webp`);
  }

  private async entries(): Promise<LocalSelectionEntry[]> {
    const raw = await readFile(join(this.dir, FILE), 'utf8').catch(() => null);
    if (!raw) return [];
    try {
      const { selections } = JSON.parse(raw) as { selections?: LocalSelectionEntry[] };
      return Array.isArray(selections) ? selections : [];
    } catch {
      // Refused, never read as empty: the next one published would write over all the others.
      this.log.warn(`${FILE} is unreadable — it is refused until it is repaired.`);
      throw new ConflictException('store.index_unreadable');
    }
  }

  /** One change at a time, written aside then renamed: never a truncated file. */
  private change(how: (entries: LocalSelectionEntry[]) => LocalSelectionEntry[]): Promise<void> {
    const next = this.writes.then(async () => {
      const selections = how(await this.entries());
      await mkdir(this.dir, { recursive: true });
      const tmp = join(this.dir, `${FILE}.${process.pid}.tmp`);
      await writeFile(tmp, JSON.stringify({ selections }, null, 2), 'utf8');
      await rename(tmp, join(this.dir, FILE));
    });
    this.writes = next.catch(() => undefined);
    return next;
  }
}

/** A demo's store is read-only. */
function refuseOnDemo(): void {
  if (isDemoMode()) throw new ForbiddenException('store.demo_disabled');
}

function shownOf(entry: LocalSelectionEntry): Omit<LocalSelection, 'own'> {
  const { id, name, description, language, author, revision, picture, quizzes } = entry;
  return {
    key: id,
    id: `local:${id}`,
    name,
    description,
    language,
    author: author.name,
    source: '',
    page: null,
    reportUrl: null,
    updatedAt: entry.sharedAt,
    version: entry.sha256,
    revision,
    picture,
    quizzes,
  };
}
