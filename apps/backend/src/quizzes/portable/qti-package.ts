import { BadRequestException } from '@nestjs/common';
import { type FieldValues, OPTION_ORDER } from '@quiz-dock/contracts';
import { strFromU8 } from 'fflate';
import { posix } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { questionContentSchema, questionIssues } from '../../questions/dto/question-content.schema';
import { importItem } from '../../qti/item-import';
import type { ImportedItem, QtiChange, QtiLeftReason } from '../../qti/item-reader';
import type { ItemPicture } from '../../qti/item-markdown';
import { isQti1, isQti2, toQti3 } from '../../qti/qti2';
import {
  childNamed,
  descendants,
  isElement,
  plainText,
  readXml,
  type XmlElement,
} from '../../qti/xml-tree';
import { type ArchiveLimits, readArchive } from './bundle-archive';
import { BUNDLE_FORMAT, type QuestionBundleItem, type QuizBundle } from './quiz-bundle.schema';

/**
 * A QTI content package (a zip with its `imsmanifest.xml`), or one item alone, as a
 * bundle to import (SPECIFICATIONS-ANSWER-MODEL §8 quater, 4b), with what became of each
 * of its items. QTI 2.1 and 2.2 are brought to QTI 3 first.
 */

export interface QtiImportReport {
  source: 'qti';
  converted: number;
  /** Questions that still lack something (a picture's words), by their place in the quiz. */
  incomplete: number[];
  /** Questions graded otherwise than in the file: each by its id and its place in the quiz. */
  simplified: { id: string; question: number; prompt: string; changes: QtiChange[] }[];
  /** Items left out: how the file calls them, and why. */
  left: { title: string; reason: QtiLeftReason; interaction?: string }[];
}

const MANIFEST = 'imsmanifest.xml';
/** The pictures a question may hold; anything else in the package is passed over. */
const PICTURE = /\.(png|jpe?g|gif|webp|avif)$/i;
/** Resource types, of QTI 3 and of 2.x (`assessment` for a test in some 2.1 packages). */
const ITEM_TYPE = /^imsqti_(?:apip)?item_xmlv[23]p\d+/;
const TEST_TYPE = /^imsqti_(?:test|assessment)_xmlv[23]p\d+/;
const QTI1_TYPE = /^imsqti_xmlv1p\d+/;
const ITEMS_MAX = 500;

interface Source {
  title: string;
  items: { path: string; xml: string }[];
  files: Record<string, Uint8Array>;
}

/** A question on its way in: its bundle's item, and the pictures it needs. */
interface Converted {
  title: string;
  item: QuestionBundleItem;
  media: string[];
  changes: QtiChange[];
}

export class QtiPackage {
  /** The pictures, by the path the bundle gives them. */
  readonly files: Record<string, Uint8Array> = {};
  private questions: Converted[] = [];
  private readonly left: QtiImportReport['left'] = [];

  constructor(private readonly title: string) {}

  /** The bundle to import; refused when no item could be a question. */
  bundle(): QuizBundle {
    if (this.questions.length === 0) {
      throw new BadRequestException({
        code: 'import.qti_empty',
        params: { count: this.left.length },
        left: this.left,
      });
    }
    return {
      format: BUNDLE_FORMAT,
      quiz: { title: this.title },
      items: this.questions.map((q) => q.item),
    };
  }

  /** What became of the file; `ids` are the questions' own, in their order. */
  report(ids: readonly string[] = []): QtiImportReport {
    const numbered = this.questions.map((q, i) => ({ ...q, question: i + 1 }));
    return {
      source: 'qti',
      converted: this.questions.length,
      incomplete: numbered
        .filter(({ item }) => questionIssues(completenessOf(item)).length > 0)
        .map((q) => q.question),
      simplified: numbered
        .filter((q) => q.changes.length > 0)
        .map(({ question, item, title, changes }) => ({
          id: ids[question - 1] ?? '',
          question,
          prompt: item.prompt.replace(/\s+/g, ' ').slice(0, 200) || title,
          changes,
        })),
      left: this.left,
    };
  }

  /** Leaves out the questions whose pictures the application refused. */
  withoutMedia(refused: ReadonlySet<string>): void {
    const usable = (q: Converted) => !q.media.some((path) => refused.has(path));
    for (const q of this.questions.filter((q) => !usable(q))) {
      this.left.push({ title: q.title, reason: 'picture' });
    }
    this.questions = this.questions.filter(usable);
  }

  add(source: Source, path: string, xml: string): void {
    const read = importItem(xml);
    const title = read.title || posix.basename(path);
    if ('left' in read) {
      const { left: reason, interaction } = read;
      this.left.push({ title, reason, ...(interaction ? { interaction } : {}) });
      return;
    }
    const media: string[] = [];
    const keep = (picture: ItemPicture): string | null => {
      const file = resolve(path, picture.src);
      const bytes = file === null ? undefined : source.files[file];
      if (!bytes || !PICTURE.test(file!)) return null;
      const known = Object.keys(this.files).find((name) => this.files[name] === bytes);
      const ext = posix.extname(file!).toLowerCase();
      const name = known ?? `media/qti-${Object.keys(this.files).length + 1}${ext}`;
      this.files[name] = bytes;
      media.push(name);
      return name;
    };
    const item = bundleItem(read.imported, keep);
    if (!item) {
      this.left.push({ title, reason: 'media_missing' });
    } else if (!fits(item)) {
      this.left.push({ title, reason: 'too_long' });
    } else {
      this.questions.push({ title, item, media, changes: read.imported.changes });
    }
  }
}

/** Where a reference of an item leads in the package; null outside of it. */
function resolve(item: string, src: string): string | null {
  if (!src || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)) return null;
  let path = src.split(/[?#]/)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not encoded: as it is written.
  }
  const joined = posix.normalize(posix.join(posix.dirname(item), path));
  return joined.startsWith('..') || joined.startsWith('/') ? null : joined;
}

/** An interaction's own fields, where there are some. */
const held = (fields: FieldValues) => (Object.keys(fields).length > 0 ? { fields } : {});

/** An imported item as a bundle's question; null when a picture of its is not in the package. */
function bundleItem(
  { question, picture, explanation }: ImportedItem,
  keep: (picture: ItemPicture) => string | null,
): QuestionBundleItem | null {
  const media = picture ? keep(picture) : undefined;
  const options = question.options.map((o, i) => ({
    ...(o.text ? { text: o.text } : {}),
    ...(o.picture ? { media: keep(o.picture), alt: o.picture.alt.slice(0, 300) } : {}),
    color: OPTION_ORDER[i].color,
    shape: OPTION_ORDER[i].shape,
    isCorrect: o.isCorrect,
    ...(o.correctOrderIndex === null ? {} : { correctOrderIndex: o.correctOrderIndex }),
    ...held(o.fields),
  }));
  if (media === null || options.some((o) => o.media === null)) return null;
  return {
    kind: 'question',
    type: question.type,
    prompt: question.prompt,
    ...(media ? { media } : {}),
    ...(explanation ? { answerExplanation: explanation } : {}),
    ...(question.scoring === 'standard' ? {} : { scoring: question.scoring }),
    ...(question.multiSelect ? { multiSelect: true } : {}),
    ...(question.numericValue === null ? {} : { numericValue: question.numericValue }),
    ...(question.numericTolerance === null ? {} : { numericTolerance: question.numericTolerance }),
    ...(options.length > 0 ? { options: options as QuestionBundleItem['options'] } : {}),
    ...(question.acceptedAnswers.length > 0 ? { acceptedAnswers: question.acceptedAnswers } : {}),
    ...held(question.fields),
  };
}

/** A stand-in for the pictures, whose ids come with their upload. */
const ANY_MEDIA = '0'.repeat(26);
const contentOf = (item: QuestionBundleItem) => ({
  ...item,
  // Its picture is an upload's id there; its presence is all that counts here.
  media: undefined,
  options: (item.options ?? []).map(({ media, ...o }) => ({
    ...o,
    ...(media ? { mediaId: ANY_MEDIA } : {}),
  })),
  acceptedAnswers: (item.acceptedAnswers ?? []).map((text) => ({ text })),
});
const fits = (item: QuestionBundleItem) => questionContentSchema.safeParse(contentOf(item)).success;
const completenessOf = (item: QuestionBundleItem) => ({
  ...contentOf(item),
  media: { visual: item.media },
});

const nameOf = (originalname: string | undefined) =>
  originalname
    ?.split(/[\\/]/)
    .pop()
    ?.replace(/\.[^.]+$/, '')
    .trim();

/** A document as QTI 3, whichever of 2.1, 2.2 and 3 it is written in. */
const xmlOf = (bytes: Uint8Array) => toQti3(strFromU8(bytes));

/** The package's items in the order of its test, then the others in the manifest's. */
function openPackage(files: Record<string, Uint8Array>, manifestPath: string): Source {
  const manifest = readXml(strFromU8(files[manifestPath]));
  if (manifest?.name !== 'manifest') throw new BadRequestException('import.qti_manifest');
  const root = posix.dirname(manifestPath);
  const at = (href: string) => resolve(posix.join(root, 'x'), href);
  const resources = descendants(manifest).filter((e) => e.name === 'resource');
  const ofType = (type: RegExp) =>
    resources
      .filter((r) => type.test(r.attributes.type ?? ''))
      .map((r) => at(r.attributes.href ?? ''))
      .filter((path): path is string => path !== null && !!files[path]);
  const [testPath] = ofType(TEST_TYPE);
  const test = testPath ? readXml(xmlOf(files[testPath])) : null;
  const inTest = (test ? descendants(test) : [])
    .filter((e) => e.name === 'qti-assessment-item-ref')
    .map((e) => resolve(testPath, e.attributes.href ?? ''))
    .filter((path): path is string => path !== null && !!files[path]);
  const paths = [...new Set([...inTest, ...ofType(ITEM_TYPE)])];
  if (paths.length === 0 && resources.some((r) => QTI1_TYPE.test(r.attributes.type ?? ''))) {
    throw new BadRequestException('import.qti_version');
  }
  return {
    title: test?.attributes.title?.trim() || titleIn(manifest),
    items: paths.map((path) => ({ path, xml: xmlOf(files[path]) })),
    files,
  };
}

/** The title its metadata give the package (LOM: `general/title/string`). */
function titleIn(manifest: XmlElement): string {
  const general = descendants(childNamed(manifest, 'metadata') ?? manifest).find(
    (e) => e.name === 'general',
  );
  const title = childNamed(general, 'title');
  return title ? title.children.filter(isElement).map(plainText).join(' ').trim() : '';
}

/** Reads a QTI file; null when it is none (a quiz of QuizDock's, a spreadsheet). */
export async function qtiPackage(
  buffer: Buffer,
  originalname: string | undefined,
  limits: ArchiveLimits,
): Promise<QtiPackage | null> {
  const source = sourceOf(buffer, limits);
  if (!source) return null;
  if (source.items.length > ITEMS_MAX) throw new BadRequestException('import.bundle_too_large');
  if (source.items.length === 0) throw new BadRequestException('import.qti_manifest');
  const title = (source.title || nameOf(originalname) || 'QTI').slice(0, 200);
  const quiz = new QtiPackage(title);
  for (const { path, xml } of source.items) {
    quiz.add(source, path, xml);
    // Each item is graded many times over: the rooms being played go first.
    await setImmediate();
  }
  return quiz;
}

function sourceOf(buffer: Buffer, limits: ArchiveLimits): Source | null {
  if (buffer.length < 4) return null;
  if (buffer.readUInt32LE(0) !== 0x04034b50) {
    const xml = buffer.toString('utf8');
    if (!/^\uFEFF?\s*</.test(xml)) return null;
    if (isQti1(xml)) throw new BadRequestException('import.qti_version');
    if (!isQti2(xml) && !xml.includes('qti-assessment-item')) return null;
    return { title: '', items: [{ path: 'item.xml', xml: toQti3(xml) }], files: {} };
  }
  const names: string[] = [];
  const files = readArchive(
    new Uint8Array(buffer),
    (name) => {
      names.push(name);
      return /\.xml$/i.test(name) || PICTURE.test(name);
    },
    limits,
  );
  if (names.includes('quiz.json')) return null;
  // At the package's root by the standard; one folder down when the folder itself was zipped.
  const manifest =
    names.find((n) => n === MANIFEST) ?? names.find((n) => /^[^/]+\/imsmanifest\.xml$/.test(n));
  return manifest ? openPackage(files, manifest) : null;
}
