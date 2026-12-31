import { joinTypography } from '../../themes/theme-typography';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { type Prisma, type Quiz, QuizStatus } from '@prisma/client';
import { strFromU8, strToU8, type Zippable, zipSync } from 'fflate';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  questionMediaHeld,
  questionMediaIds,
  questionStepCreate,
} from '../../questions/question-data';
import { slideStepCreate } from '../../slides/slide-data';
import { slideMediaIds } from '../../slides/slide-media';
import { quizSteps } from '../../steps/step-rows';
import { incompleteSteps } from '../quiz-complete';
import { archiveLimits, readArchive } from './bundle-archive';
import {
  BundleContentError,
  collectMediaIds,
  collectMediaPaths,
  loadExportable,
  fromBundle,
  type ItemsBundle,
  slugify,
  slugOf,
} from './quiz-bundle';
import type { BundleMediaMeta } from './quiz-bundle.schema';
import { bundleOf, parseBundle } from './step-bundle';
import { mediaUrl } from '../../media/media.config';
import { type ThemeExport, ThemePortableService } from '../../themes/theme-portable.service';
import { ThemesService } from '../../themes/themes.service';

import { EXT_BY_MIME, MIME_BY_EXT } from './media-types';
import { kahootSpreadsheet, type KahootImportReport } from './kahoot-spreadsheet';
import { qtiPackage, type QtiImportReport } from './qti-package';
import { collectionReadme, README } from '../../store/collection-readme';

export { slugify };

const MANIFEST = 'quiz.json';

/** What a quiz's content is read with: the database, or a transaction on it. */
type ContentDb = Pick<Prisma.TransactionClient, 'quiz' | 'step' | 'mediaAsset'>;

/** Which quiz of the store a copy is installed from, and which version of it. */
export interface StoreOrigin {
  /** Its id in the community store, or `local:<id>` for a quiz of the hosts here. */
  source: string;
  version: string | null;
  /** That version's number, when the store says one. */
  revision?: number | null;
}

const storeColumns = (store?: StoreOrigin) =>
  store
    ? {
        storeSource: store.source,
        storeVersion: store.version,
        storeRevision: store.revision ?? null,
      }
    : {};

export interface BundleFile {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
}

/**
 * Quiz import / export (#19) as a portable bundle: `quiz.json` + `media/`,
 * zipped. Importing always creates a new draft owned by the caller, with its
 * own copies of the media — nothing is merged or overwritten.
 */
@Injectable()
export class QuizPortableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly themes?: ThemePortableService,
  ) {}

  /**
   * Zips a quiz, scoped to `ownerId` from the API (any quiz when omitted: the
   * operator CLI). An export fixes the `slug` (derived from the title the first
   * time) so the bundle and the row agree, and the filename mirrors it. It does
   * **not** move `revision`: that counter belongs to sharing (#39), and a backup
   * export must not announce a new version of a template.
   */
  async exportZip(
    id: string,
    ownerId?: string,
    /** What the bundle says of the quiz's theme (docs/themes.md). */
    theme: ThemeExport = 'full',
    /** For a collection of the store: a README beside. */
    forCollection = false,
  ): Promise<{ filename: string; zip: Buffer }> {
    const [found] = await loadExportable(this.prisma, { id, ownerId });
    if (!found) throw new NotFoundException('quiz.not_found');
    const stamped = await this.prisma.quiz.update({
      where: { id: found.id },
      data: { slug: slugOf(found) },
      select: { slug: true, revision: true, updatedAt: true },
    });
    const quiz = { ...found, ...stamped };

    // Media go in stored, not deflated: they are compressed already (WebP, MP4, MP3…),
    // and deflating them ran for seconds on the event loop, every live room waiting.
    const files: Zippable = {};
    const pathById = new Map<string, string>();
    const metaByPath: Record<string, BundleMediaMeta> = {};
    for (const mediaId of collectMediaIds(quiz)) {
      const asset = await this.media.readAsset(mediaId);
      if (!asset) continue; // dangling reference: the export simply drops it
      const path = `media/${mediaId}.${EXT_BY_MIME[asset.mime] ?? 'bin'}`;
      pathById.set(mediaId, path);
      files[path] = [new Uint8Array(asset.buffer), { level: 0 }];
      const row = asset.asset;
      metaByPath[path] = {
        alt: row.alt,
        ...(row.credit ? { credit: row.credit } : {}),
        ...(row.name ? { name: row.name } : {}),
        durationMs: row.durationMs ?? undefined,
        peaks: row.kind === 'audio' ? row.peaks : undefined,
        origin: row.audioOrigin ?? undefined,
        loudnessLufs: row.loudnessLufs ?? undefined,
        peakDbfs: row.peakDbfs ?? undefined,
      };
    }
    // The theme's files join the same folder (docs/themes.md).
    const themeBlock = await this.themes?.exportBlock(
      ThemesService.refOf(quiz),
      theme,
      async (mediaId) => {
        const file = await this.themes!.fileOf(mediaId);
        if (!file) return undefined;
        files[file.path] = [new Uint8Array(file.bytes), { level: 0 }];
        if (Object.keys(file.meta).length) metaByPath[file.path] = file.meta;
        return file.path;
      },
    );
    // A media that could not be read keeps its route: harmless on re-import (rejected as missing).
    const bundle = bundleOf(
      quiz,
      (mediaId) => pathById.get(mediaId) ?? mediaUrl(mediaId),
      metaByPath,
      { theme: themeBlock, styles: theme !== 'none' },
    );
    files[MANIFEST] = strToU8(JSON.stringify(bundle, null, 2));
    if (forCollection) files[README] = collectionReadme(bundle.quiz);
    const zip = Buffer.from(zipSync(files, { level: 6 }));
    return { filename: `${slugOf(quiz)}.quizdock.zip`, zip };
  }

  /**
   * Imports a zip bundle or a bare `quiz.json`, a Kahoot sheet, a QTI package or item, as
   * a new draft of `ownerId` — or, `ready`, a quiz to present at once when nothing is
   * missing from it.
   */
  async importBundle(
    ownerId: string,
    file: BundleFile | undefined,
    options: {
      /** The application's own bundle (a sample): its media are taken on a demo too. */
      seeding?: boolean;
      /** From the store: finished by its author, there is nothing to publish again. */
      ready?: boolean;
      /** The store's quiz it is, and its version: kept on the copy, for its owner's store alone. */
      store?: StoreOrigin;
      /** A new copy, even beside one left as it was. */
      another?: boolean;
    } = {},
  ): Promise<
    Quiz & { importReport?: KahootImportReport | QtiImportReport; importWarnings?: string[] }
  > {
    const stored: string[] = [];
    try {
      return await this.importInto(ownerId, file, options, stored);
    } catch (err) {
      // Refused, or stopped, after some of its media were stored: nothing holds them.
      if (stored.length) await this.media.releaseUnused(stored);
      throw err;
    }
  }

  /** `importBundle`, saying in `stored` each media as it stores it. */
  private async importInto(
    ownerId: string,
    file: BundleFile | undefined,
    options: NonNullable<Parameters<QuizPortableService['importBundle']>[2]>,
    stored: string[],
  ): ReturnType<QuizPortableService['importBundle']> {
    if (!file) throw new BadRequestException('import.file_missing');
    // The same file again: the copy its owner already has, unless they changed it since.
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    if (!options.seeding && !options.another) {
      const already = await this.untouchedImport(ownerId, sha256);
      if (already && !options.store) return already;
      // Imported by hand, or before the store kept what it installs: it knows it from now on.
      if (already)
        return this.prisma.quiz.update({
          where: { id: already.id },
          data: { ...storeColumns(options.store), updatedAt: already.updatedAt },
        });
    }
    const kahoot = kahootSpreadsheet(file.buffer, file.originalname);
    const qti = kahoot
      ? null
      : await qtiPackage(file.buffer, file.originalname, archiveLimits(this.media.maxUploadBytes));
    const unpacked = kahoot || qti ? { manifest: '', files: qti?.files ?? {} } : this.unpack(file);
    const { files } = unpacked;
    let bundle = kahoot?.bundle ?? qti?.bundle() ?? this.parseManifest(unpacked.manifest);
    const refused = new Set<string>();

    // Media first: everything referenced must be in the zip and of a known type.
    const idByPath = new Map<string, string>();
    const kindByPath = new Map<string, 'image' | 'video' | 'audio'>();
    for (const path of collectMediaPaths(bundle)) {
      const bytes = files[path];
      if (!bytes) throw new BadRequestException({ code: 'import.media_missing', params: { path } });
      const mimetype = MIME_BY_EXT[path.slice(path.lastIndexOf('.') + 1).toLowerCase()];
      if (!mimetype) {
        throw new BadRequestException({ code: 'import.media_unsupported', params: { path } });
      }
      const buffer = Buffer.from(bytes);
      const meta = bundle.media?.[path];
      let uploaded;
      try {
        // Checked by content like any upload; a sound brings its measures (version 3).
        uploaded = await this.media.upload(
          ownerId,
          { buffer, mimetype, size: buffer.length, originalname: meta?.name ?? undefined },
          {
            durationMs: meta?.durationMs,
            peaks: meta?.peaks ? JSON.stringify(meta.peaks) : undefined,
            origin: meta?.origin,
            loudnessLufs: meta?.loudnessLufs,
            peakDbfs: meta?.peakDbfs,
          },
          { seeding: options.seeding },
        );
      } catch (err) {
        if (err instanceof BadRequestException || err instanceof PayloadTooLargeException) {
          // Another tool's picture: its question is left out, the others come in.
          if (qti) {
            refused.add(path);
            continue;
          }
          throw new BadRequestException({ code: 'import.media_unsupported', params: { path } });
        }
        throw err;
      }
      stored.push(uploaded.mediaId);
      // The alternative text travels with the file (#43, bundle version 2).
      if (meta?.alt) await this.media.setAlt(ownerId, uploaded.mediaId, meta.alt);
      // So does its credit (#53): a CC-BY licence follows the quiz wherever it is shared.
      if (meta?.credit) await this.media.setCredit(ownerId, uploaded.mediaId, meta.credit);
      idByPath.set(path, uploaded.mediaId);
      kindByPath.set(path, uploaded.kind);
    }

    if (qti && refused.size > 0) {
      qti.withoutMedia(refused);
      bundle = qti.bundle();
    }

    let imported;
    try {
      imported = fromBundle(
        bundle,
        (path) => idByPath.get(path) as string,
        (path) => kindByPath.get(path) ?? 'image',
      );
    } catch (err) {
      if (err instanceof BundleContentError) throw invalidItem(err);
      throw err;
    }

    // Its theme (version 8): reused, copied, or given up for its parent, said.
    const theme = (await this.themes?.importBlock(
      ownerId,
      joinTypography(bundle.theme, bundle.themeTypography),
      files,
      bundle.media,
    )) ?? {
      ref: null,
      warnings: [],
    };

    const questionIds: string[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.create({
        data: {
          ownerId,
          title: imported.title,
          description: imported.description,
          language: imported.language,
          feedbackEnabled: imported.feedbackEnabled,
          mediaTailS: imported.mediaTailS,
          coverMediaId: imported.coverMediaId,
          themeId: theme.ref && 'id' in theme.ref ? theme.ref.id : null,
          themeBuiltin: theme.ref && 'builtin' in theme.ref ? theme.ref.builtin : null,
          // A copy carries nothing of its origin (#39), its slug included: the new
          // owner's first export fixes one, or a republished copy would share it (#21).
          slug: null,
          namespace: null,
          // The copy has never been shared: its publication counter starts at zero,
          // and the bundle's number stays what it always was — the origin's (#39).
          revision: 0,
          domain: imported.domain,
          audience: imported.audience,
          difficulty: imported.difficulty,
          tags: imported.tags,
          license: imported.license,
          status: QuizStatus.draft,
          questionCount: imported.questions.length,
        },
      });
      // The sequence: each slide before the question it names, in its order; the rest at the end.
      const before = (question: number | null) =>
        imported.slides
          .filter((s) => s.beforeQuestion === question)
          .sort((a, b) => a.orderIndex - b.orderIndex)
          .map((s) => ({ slide: s.content, layout: s.layout }));
      const sequence = [
        ...imported.questions.flatMap((dto, i) => [
          ...before(i),
          { question: dto, layout: imported.questionLayouts?.[i] },
        ]),
        ...imported.slides
          .filter(
            (s) =>
              s.beforeQuestion === null ||
              s.beforeQuestion < 0 ||
              s.beforeQuestion >= imported.questions.length,
          )
          .sort((a, b) => a.orderIndex - b.orderIndex)
          .map((s) => ({ slide: s.content, layout: s.layout })),
      ];
      // One by one: a step's nested answers and elements are created with it.
      for (const [orderIndex, item] of sequence.entries()) {
        const step =
          'question' in item
            ? questionStepCreate(item.question, orderIndex, questionMediaIds(item.question))
            : slideStepCreate(item.slide, orderIndex);
        // A question is given its id here, a slide gets its own from the database.
        if ('id' in step) questionIds.push(step.id);
        await tx.step.create({
          data: {
            quizId: quiz.id,
            ...step,
            // Its layout (version 11), kept as written.
            ...(item.layout ? { layout: item.layout } : {}),
          },
        });
      }
      return quiz;
    });
    const ready =
      options.ready &&
      result.questionCount > 0 &&
      (await incompleteSteps(this.prisma, result.id)) === 0;
    // What it is now is what the file made it: kept to tell an untouched copy later.
    const data = {
      ...(ready ? { status: QuizStatus.ready } : {}),
      ...storeColumns(options.store),
      ...(options.seeding
        ? {}
        : { importSha256: sha256, importFingerprint: await this.fingerprint(result.id) }),
    };
    const origin = Object.keys(data).length
      ? await this.prisma.quiz.update({ where: { id: result.id }, data })
      : {};
    return {
      ...result,
      ...origin,
      ...(kahoot ? { importReport: kahoot.report } : {}),
      ...(qti ? { importReport: qti.report(questionIds) } : {}),
      ...(theme.warnings.length ? { importWarnings: theme.warnings } : {}),
    };
  }

  /** Whether a quiz is still what its file made it: its owner changed nothing in it. */
  async isUntouched(
    quiz: Pick<Quiz, 'id' | 'importFingerprint'>,
    db: ContentDb = this.prisma,
  ): Promise<boolean> {
    return (
      quiz.importFingerprint !== null &&
      quiz.importFingerprint === (await this.fingerprint(quiz.id, db))
    );
  }

  /**
   * Puts what quiz `fromId` holds in the place of what `intoId` held, then deletes the first:
   * a new version of an installed quiz. The quiz stays the same one (its selections, its past
   * sessions, whom it is shared with, a status its owner chose), with other steps.
   * `untouched`: only while it is as it was installed, looked at with the quiz held; else
   * `store.copy_changed`. When it is not done, the new version is deleted, the quiz left as it was.
   */
  async replaceContent(
    ownerId: string,
    intoId: string,
    fromId: string,
    options: { untouched?: boolean } = {},
  ): Promise<Quiz> {
    try {
      return await this.takeContent(ownerId, intoId, fromId, options);
    } catch (err) {
      await this.discard(ownerId, fromId);
      throw err;
    }
  }

  private async takeContent(
    ownerId: string,
    intoId: string,
    fromId: string,
    { untouched }: { untouched?: boolean },
  ): Promise<Quiz> {
    const [into, from] = await Promise.all(
      [intoId, fromId].map((id) =>
        this.prisma.quiz.findFirstOrThrow({
          where: { id, ownerId },
          omit: { storeSource: false, storeVersion: false, storeRevision: false },
        }),
      ),
    );
    const { questions, slides } = await quizSteps(this.prisma, intoId);
    const quiz = await this.prisma.$transaction(async (tx) => {
      if (untouched) {
        // Held with its steps: a change saved meanwhile is seen here, a later one waits.
        await tx.$queryRaw`SELECT 1 FROM "quiz" WHERE "id" = ${intoId}::char(26) FOR UPDATE`;
        await tx.$queryRaw`SELECT 1 FROM "step" WHERE "quiz_id" = ${intoId}::char(26) FOR UPDATE`;
        const held = await tx.quiz.findUniqueOrThrow({
          where: { id: intoId },
          select: { id: true, importFingerprint: true },
        });
        if (!(await this.isUntouched(held, tx))) throw new ConflictException('store.copy_changed');
      }
      await tx.step.deleteMany({ where: { quizId: intoId } });
      await tx.step.updateMany({ where: { quizId: fromId }, data: { quizId: intoId } });
      await tx.quiz.delete({ where: { id: fromId } });
      return tx.quiz.update({
        where: { id: intoId },
        data: {
          title: from.title,
          description: from.description,
          language: from.language,
          feedbackEnabled: from.feedbackEnabled,
          mediaTailS: from.mediaTailS,
          coverMediaId: from.coverMediaId,
          themeId: from.themeId,
          themeBuiltin: from.themeBuiltin,
          domain: from.domain,
          audience: from.audience,
          difficulty: from.difficulty,
          tags: from.tags,
          license: from.license,
          questionCount: from.questionCount,
          importSha256: from.importSha256,
          importFingerprint: from.importFingerprint,
          storeSource: from.storeSource,
          storeVersion: from.storeVersion,
          storeRevision: from.storeRevision,
          // Ready only when the new version is too; a draft its owner wanted stays one.
          status: from.status === QuizStatus.ready ? into.status : QuizStatus.draft,
        },
      });
    });
    await this.media.releaseUnused([
      into.coverMediaId,
      ...questions.flatMap(questionMediaHeld),
      ...slides.flatMap(slideMediaIds),
    ]);
    return quiz;
  }

  /** Deletes a quiz just made, which nobody has seen yet, and the media it alone holds. */
  private async discard(ownerId: string, id: string): Promise<void> {
    const quiz = await this.prisma.quiz.findFirst({
      where: { id, ownerId },
      select: { coverMediaId: true },
    });
    if (!quiz) return;
    const { questions, slides } = await quizSteps(this.prisma, id);
    await this.prisma.quiz.deleteMany({ where: { id } });
    await this.media.releaseUnused([
      quiz.coverMediaId,
      ...questions.flatMap(questionMediaHeld),
      ...slides.flatMap(slideMediaIds),
    ]);
  }

  /** The owner's quiz imported from this very file and left as it was, the newest; null if none. */
  private async untouchedImport(ownerId: string, sha256: string): Promise<Quiz | null> {
    const copies = await this.prisma.quiz.findMany({
      where: { ownerId, importSha256: sha256, status: { not: QuizStatus.archived } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    for (const copy of copies) {
      if (await this.isUntouched(copy)) return copy;
    }
    return null;
  }

  /**
   * What a quiz holds, as one hash: its settings, its steps in their order and
   * its media by their bytes, alt text and credit. Not what changes without an
   * edit: its slug and revision (an export or a share sets them), its status,
   * its dates, the name a media is stored under.
   */
  async fingerprint(id: string, db: ContentDb = this.prisma): Promise<string> {
    const [quiz] = await loadExportable(db, { id });
    if (!quiz) return '';
    const ids = [...collectMediaIds(quiz)];
    const rows = ids.length
      ? await db.mediaAsset.findMany({
          where: { id: { in: ids } },
          select: { id: true, blobSha256: true, alt: true, credit: true },
        })
      : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const pathOf = (mediaId: string) => `media/${byId.get(mediaId)?.blobSha256 ?? mediaId}`;
    const meta: Record<string, BundleMediaMeta> = {};
    // In the quiz's own order: the database gives its rows in any, and another one from day to day; a
    // quiz nobody touched would read as changed.
    for (const id of ids) {
      const row = byId.get(id);
      if (!row) continue;
      meta[pathOf(row.id)] = { alt: row.alt, ...(row.credit ? { credit: row.credit } : {}) };
    }
    const bundle = bundleOf(quiz, pathOf, meta, { styles: true });
    const held = {
      ...bundle,
      quiz: { ...bundle.quiz, slug: undefined, revision: undefined, updatedAt: undefined },
      theme: [quiz.themeId, quiz.themeBuiltin],
    };
    return createHash('sha256').update(JSON.stringify(held)).digest('hex');
  }

  /** A zip (manifest + media) or a bare JSON manifest. */
  private unpack(file: BundleFile): { manifest: string; files: Record<string, Uint8Array> } {
    const isZip = file.buffer.length >= 4 && file.buffer.readUInt32LE(0) === 0x04034b50;
    if (!isZip) return { manifest: file.buffer.toString('utf8'), files: {} };
    // Only the manifest and flat `media/*` entries are kept, each within the upload limit.
    const files = readArchive(
      new Uint8Array(file.buffer),
      (name) => name === MANIFEST || /^media\/[^/]+$/.test(name),
      archiveLimits(this.media.maxUploadBytes),
    );
    const manifest = files[MANIFEST];
    if (!manifest) throw new BadRequestException('import.invalid_bundle');
    return { manifest: strFromU8(manifest), files };
  }

  private parseManifest(text: string): ItemsBundle {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new BadRequestException('import.invalid_bundle');
    }
    let parsed: ReturnType<typeof parseBundle>;
    try {
      parsed = parseBundle(json);
    } catch (err) {
      // A step (version 11) this instance cannot read.
      if (err instanceof BundleContentError) throw invalidItem(err);
      throw err;
    }
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new BadRequestException({
        code: 'import.invalid_bundle',
        params: { field: issue?.path.join('.') || '_' },
      });
    }
    return parsed.data;
  }
}

/** An item of the manifest the import refuses: which one, and its field at fault. */
function invalidItem(err: BundleContentError): BadRequestException {
  return new BadRequestException({
    code: 'import.invalid_item',
    params: { item: err.item + 1, field: err.issues[0]?.field ?? '_' },
  });
}
