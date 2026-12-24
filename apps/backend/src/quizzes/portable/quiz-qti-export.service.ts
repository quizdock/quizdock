import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { MediaAsset } from '@prisma/client';
import { fillVariables, quizVariables } from '@quiz-dock/contracts';
import { strToU8, type Zippable, zipSync } from 'fflate';
import { MediaService } from '../../media/media.service';
import { mediaUrl } from '../../media/media.config';
import { PrismaService } from '../../prisma/prisma.service';
import { exportItem, type QtiStricter, stricterIn } from '../../qti/item-export';
import { itemMediaId, itemQuestionOf } from '../../qti/question-item';
import { element, writeXml } from '../../qti/xml-tree';
import { storedQuestionIssues } from '../../questions/question-data';
import { type ExportableQuiz, loadExportable, slugOf } from './quiz-bundle';
import { EXT_BY_MIME } from './media-types';

/** What a QTI package takes of a quiz, and what stays in QuizDock. */
export interface QtiExportReport {
  /** The questions that go, in their order. */
  questions: number;
  pictures: boolean;
  sounds: boolean;
  videos: boolean;
  explanations: boolean;
  /** Left out, by their place in the quiz: what each still needs (`question.…` codes). */
  incomplete: { question: number; issues: string[] }[];
  /** Graded more strictly by another tool. */
  stricter: { question: number; reasons: QtiStricter[] }[];
  slides: number;
  hints: number;
  fifties: number;
  /** It has a theme of its own. */
  theme: boolean;
}

type Question = ExportableQuiz['questions'][number];

/** What a picture written in a text points at, before its id. */
const MEDIA_ROUTE = mediaUrl('');

/**
 * A quiz as a QTI 3 content package for another tool (SPECIFICATIONS-ANSWER-MODEL §8 quater,
 * 4d), next to the ordinary export, which keeps all of it.
 */
@Injectable()
export class QuizQtiExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  async report(id: string, ownerId: string): Promise<QtiExportReport> {
    const quiz = await this.load(id, ownerId);
    const numbered = quiz.questions.map((q, i) => ({ q, question: i + 1, issues: issuesOf(q) }));
    const going = numbered.filter(({ issues }) => issues.length === 0);
    const some = (test: (q: Question) => unknown) => going.some(({ q }) => !!test(q));
    return {
      questions: going.length,
      pictures: some((q) => q.visualMedia?.kind === 'image' || q.options.some((o) => o.mediaId)),
      sounds: some((q) => q.audioMedia),
      videos: some((q) => q.visualMedia?.kind === 'video'),
      explanations: some((q) => q.answerExplanation),
      incomplete: numbered
        .filter(({ issues }) => issues.length > 0)
        .map(({ question, issues }) => ({ question, issues })),
      stricter: going
        .map(({ q, question }) => ({ question, reasons: stricterIn(q.scoring) }))
        .filter(({ reasons }) => reasons.length > 0),
      slides: quiz.slides.length,
      hints: quiz.questions.filter((q) => q.hint).length,
      fifties: quiz.questions.filter((q) => q.fifty).length,
      theme: !!(quiz.themeId || quiz.themeBuiltin),
    };
  }

  async export(id: string, ownerId: string): Promise<{ filename: string; zip: Buffer }> {
    const quiz = await this.load(id, ownerId);
    const files: Zippable = {};
    /** The package's path of a media, its file added the first time; null when it is gone. */
    const paths = new Map<string, string | null>();
    const add = async (mediaId: string): Promise<string | null> => {
      const known = paths.get(mediaId);
      if (known !== undefined) return known;
      const asset = await this.media.readAsset(mediaId);
      const path = asset ? `media/${mediaId}.${EXT_BY_MIME[asset.mime] ?? 'bin'}` : null;
      // Compressed already: stored as they are (see the ordinary export).
      if (asset && path) files[path] = [new Uint8Array(asset.buffer), { level: 0 }];
      paths.set(mediaId, path);
      return path;
    };

    const variables = quizVariables({
      title: quiz.title,
      description: quiz.description,
      questionCount: quiz.questions.length,
      tags: quiz.tags,
      license: quiz.license,
    });
    const items: { path: string; media: string[] }[] = [];
    for (const q of quiz.questions.filter((q) => issuesOf(q).length === 0)) {
      const prompt = fillVariables(q.prompt, variables);
      const held = mediaIdsOf(q, prompt);
      const media: string[] = [];
      for (const mediaId of held) {
        const path = await add(mediaId);
        if (path) media.push(path);
      }
      const srcOf = (mediaId: string | null) => {
        const path = mediaId && paths.get(mediaId);
        return path ? `../${path}` : null;
      };
      const question = itemQuestionOf({ ...q, prompt });
      const xml = exportItem({
        question: {
          ...question,
          options: question.options.map((o) => ({
            ...o,
            picture: o.picture && {
              ...o.picture,
              src: srcOf(itemMediaId(o.picture.src)) ?? '',
            },
          })),
        },
        explanation: q.answerExplanation && fillVariables(q.answerExplanation, variables),
        media: ownMedia(q, srcOf),
        language: quiz.language,
        pictureSrc: (src) =>
          src.startsWith(MEDIA_ROUTE) ? srcOf(src.slice(MEDIA_ROUTE.length)) : null,
      });
      if (xml === null) continue;
      const path = `items/question-${String(items.length + 1).padStart(3, '0')}.xml`;
      files[path] = strToU8(xml);
      items.push({ path, media });
    }
    if (items.length === 0) throw new BadRequestException('export.qti_empty');
    files['test.xml'] = strToU8(testOf(quiz, items));
    files['imsmanifest.xml'] = strToU8(manifestOf(quiz, items));
    return {
      filename: `${slugOf(quiz)}.qti.zip`,
      zip: Buffer.from(zipSync(files, { level: 6 })),
    };
  }

  private async load(id: string, ownerId: string): Promise<ExportableQuiz> {
    const [quiz] = await loadExportable(this.prisma, { id, ownerId });
    if (!quiz) throw new NotFoundException('quiz.not_found');
    return quiz;
  }
}

const issuesOf = (q: Question): string[] => [
  ...new Set(
    storedQuestionIssues(q as Parameters<typeof storedQuestionIssues>[0]).map((i) => i.code),
  ),
];

const IN_TEXT = new RegExp(`${MEDIA_ROUTE}([0-9A-Za-z]{26})`, 'g');

/** Every media the question's item shows: its own, its choices', those its texts hold. */
function mediaIdsOf(q: Question, prompt: string): string[] {
  const inTexts = [...`${prompt}\n${q.answerExplanation ?? ''}`.matchAll(IN_TEXT)].map((m) => m[1]);
  return [
    ...new Set(
      [q.visualMediaId, q.audioMediaId, ...q.options.map((o) => o.mediaId), ...inTexts].filter(
        (id): id is string => !!id,
      ),
    ),
  ];
}

function ownMedia(q: Question, srcOf: (id: string | null) => string | null) {
  const at = (asset: MediaAsset | null, kind: MediaAsset['kind']) => {
    const src = asset?.kind === kind ? srcOf(asset.id) : null;
    return asset && src ? { src, type: asset.mime, alt: asset.alt ?? '' } : null;
  };
  const picture = at(q.visualMedia, 'image');
  const video = at(q.visualMedia, 'video');
  const sound = at(q.audioMedia, 'audio');
  return {
    ...(picture ? { picture: { src: picture.src, alt: picture.alt } } : {}),
    ...(sound ? { sound } : {}),
    ...(video ? { video } : {}),
  };
}

const document = (root: Parameters<typeof writeXml>[0]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${writeXml(root)}\n`;

/** The test: its questions one after the other, in the quiz's order. */
const testOf = (quiz: ExportableQuiz, items: readonly { path: string }[]) =>
  document(
    element(
      'qti-assessment-test',
      {
        xmlns: 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0',
        identifier: `T_${quiz.id}`,
        title: quiz.title,
      },
      [
        element(
          'qti-test-part',
          {
            identifier: 'part-1',
            'navigation-mode': 'linear',
            'submission-mode': 'individual',
          },
          [
            element(
              'qti-assessment-section',
              { identifier: 'section-1', title: quiz.title, visible: 'false' },
              items.map(({ path }, i) =>
                element('qti-assessment-item-ref', {
                  identifier: `item-${i + 1}`,
                  href: path,
                }),
              ),
            ),
          ],
        ),
      ],
    ),
  );

const manifestOf = (quiz: ExportableQuiz, items: readonly { path: string; media: string[] }[]) => {
  const resource = (
    identifier: string,
    type: string,
    href: string,
    files: string[],
    needs: string[] = [],
  ) =>
    element('resource', { identifier, type, href }, [
      ...[href, ...files].map((file) => element('file', { href: file })),
      ...needs.map((identifierref) => element('dependency', { identifierref })),
    ]);
  return document(
    element(
      'manifest',
      {
        xmlns: 'http://www.imsglobal.org/xsd/qti/qtiv3p0/imscp_v1p1',
        identifier: `M_${quiz.id}`,
      },
      [
        element('metadata', {}, [
          element('schema', {}, ['QTI Package']),
          element('schemaversion', {}, ['3.0.0']),
        ]),
        element('organizations'),
        element('resources', {}, [
          resource(
            'test',
            'imsqti_test_xmlv3p0',
            'test.xml',
            [],
            items.map((_, i) => `item-${i + 1}`),
          ),
          ...items.map(({ path, media }, i) =>
            resource(`item-${i + 1}`, 'imsqti_item_xmlv3p0', path, media),
          ),
        ]),
      ],
    ),
  );
};
