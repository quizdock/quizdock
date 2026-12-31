import { z } from 'zod';
import { serverInteractions } from '../../interactions';
import type { InteractionGuide } from '../../interactions/interaction';
import {
  OPTION_ORDER,
  OPTIONS_MAX,
  OPTIONS_MIN,
  POINTS_MODES,
  QUESTION_TYPES,
  SCORING_BY_TYPE,
  questionContentSchema,
} from '../../questions/dto/question-content.schema';
import { slideBlockSchema } from '../../slides/dto/slide-content.schema';
import { bundleSchemaId } from './bundle-json-schema';
import {
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  type QuizBundle,
  bundleVersionOf,
  holdsOwnFields,
  quizBundleSchema,
} from './quiz-bundle.schema';

/**
 * The format guide: how to write a `quiz.json` by hand or with a chatbot
 * (the website renders it on its import page, at each release). Generated from the importer's
 * own schemas, like the JSON Schema, so every bound and every name follows the
 * code; a test keeps the committed file in step. It covers the text-only part
 * of the format: what a converted quiz can carry. Unlike the JSON Schema it is
 * not frozen per manifest version — it describes what the importer takes today.
 */
export const BUNDLE_GUIDE_FILE = 'schema/quiz-format-guide.md';

/** What each interaction says of its own questions (`interactions/`). */
const GUIDES = serverInteractions().flatMap((i) => i.guide ?? []);
const TYPE_GUIDES = Object.assign({}, ...GUIDES.map((g) => g.types)) as InteractionGuide['types'];
/**
 * The types a text-only file can hold: an image choice's answers are pictures, which the
 * guide leaves out (as every media).
 */
const GUIDE_TYPES = QUESTION_TYPES.filter((type) => type in TYPE_GUIDES);
/** Those with fields of their own, which the version depends on. */
const OWN_FIELD_TYPES = GUIDE_TYPES.filter(holdsOwnFields);

/**
 * Every field of the format is either described by the guide or left out on
 * purpose (media, layout, store metadata): a new field has to be sorted into
 * one of the two before the build passes.
 */
export const GUIDE_FIELDS = {
  bundle: {
    described: ['format', 'version', 'quiz', 'items'],
    left: ['media', 'theme', 'themeTypography'],
  },
  quiz: {
    described: ['title', 'description', 'language'],
    left: [
      'feedbackEnabled',
      'mediaTailS',
      'loudnessTargetLufs',
      'audioTarget',
      'cover',
      'slug',
      'namespace',
      'revision',
      'updatedAt',
      'domain',
      'audience',
      'difficulty',
      'tags',
      'license',
    ],
  },
  question: {
    described: [
      'kind',
      'type',
      'prompt',
      'answerExplanation',
      'timeLimitS',
      'pointsMode',
      'scoring',
      'numericValue',
      'numericTolerance',
      'options',
      'acceptedAnswers',
    ],
    left: [
      'media',
      'audio',
      'backgroundImage',
      'backgroundGradient',
      'background',
      'mediaFocus',
      'backgroundFocus',
      'textTone',
      'textOutline',
      'revealDelayS',
      'audioTarget',
      'waveformSize',
      'mediaPosition',
      'mediaStyle',
      'hint',
      'fifty',
      'timerAfterMedia',
      'multiSelect',
      'fields',
    ],
  },
  option: {
    described: ['text', 'color', 'shape', 'isCorrect', 'correctOrderIndex', 'fields'],
    left: ['media', 'alt', 'struck'],
  },
  slide: {
    described: ['kind', 'blocks'],
    left: [
      'backgroundImage',
      'backgroundGradient',
      'background',
      'mediaFocus',
      'backgroundFocus',
      'textTone',
      'textOutline',
      'image',
      'video',
      'mediaPosition',
      'mediaStyle',
      'videoLoop',
      'videoSound',
      'audio',
      'waveformSize',
      'audioTarget',
      'displayDelayS',
    ],
  },
  block: { described: ['heading', 'text'], left: ['image', 'media', 'columns'] },
} as const;

/** What each points mode means for the players. */
const POINTS_TEXT: Record<(typeof POINTS_MODES)[number], string> = {
  standard: 'faster answers score more',
  double: 'twice that',
  none: 'no points',
  fixed: 'full points whatever the speed',
};

/** A small quiz using every type once, and a slide: the guide's example, checked by a test. */
export function guideExample(): z.input<typeof quizBundleSchema> {
  const items = [
    {
      kind: 'slide',
      blocks: [
        { type: 'heading', id: 'h1', text: 'Round 1: the planets', level: 1 },
        { type: 'text', id: 't1', md: 'Eight questions, **double points** on the galaxy.' },
      ],
    },
    ...GUIDE_TYPES.map(
      (type) =>
        ({ kind: 'question', type, ...TYPE_GUIDES[type].example }) as z.input<
          typeof quizBundleSchema
        >['items'][number],
    ),
  ] as z.input<typeof quizBundleSchema>['items'];
  return {
    format: BUNDLE_FORMAT,
    // The lowest version it needs, as an export stamps it.
    version: bundleVersionOf(items as QuizBundle['items']),
    quiz: { title: 'Space', language: 'en' },
    items,
  };
}

/**
 * A node of a generated JSON Schema, walked by hand. Typed as if every keyword
 * were there: one that is not throws, and the tests read every path.
 */
export interface JsonSchema {
  properties: Record<string, JsonSchema>;
  items: JsonSchema;
  anyOf: JsonSchema[];
  oneOf: JsonSchema[];
  type?: string;
  const?: string;
  default?: number;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
}
export const jsonSchema = (schema: z.ZodType): JsonSchema =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
/** The non-null branch of an optional/nullable property. */
const branch = (prop: JsonSchema): JsonSchema =>
  prop.anyOf ? prop.anyOf.find((b) => b.type !== 'null')! : prop;

export function bundleGuideText(): string {
  const example = guideExample();
  const version = example.version ?? BUNDLE_VERSION;
  const plain = bundleVersionOf(
    (example as QuizBundle).items.filter(
      (it) => it.kind !== 'question' || !holdsOwnFields(it.type),
    ),
  );
  const q = jsonSchema(questionContentSchema).properties;
  const quiz = jsonSchema(quizBundleSchema).properties.quiz.properties;
  const option = q.options.items.properties;
  const leaves = jsonSchema(slideBlockSchema).anyOf[0].oneOf;
  const block = (type: string) => leaves.find((b) => b.properties.type.const === type)!.properties;
  const heading = block('heading');
  const text = block('text');
  const time = q.timeLimitS;
  const scoring = GUIDE_TYPES.filter((t) => SCORING_BY_TYPE[t].length)
    .map((t) => `\`${SCORING_BY_TYPE[t].join('`, `')}\` for ${t}`)
    .join(', ');
  const palette = OPTION_ORDER.map((p, i) => `${i + 1}. \`${p.color}\` / \`${p.shape}\``).join(
    '\n',
  );
  const left = (keys: readonly string[]) => keys.map((k) => `\`${k}\``).join(', ');

  return `# QuizDock quiz file — format guide

<!-- Generated by \`pnpm generate:schema\` from the importer's schemas. Do not edit by hand. -->

How to write a QuizDock quiz file (\`quiz.json\`) that the importer accepts, text
only. It writes manifest version ${version} of the format \`${BUNDLE_FORMAT}\`; the
structure is also published as a JSON Schema: ${bundleSchemaId(version)}

## The file

\`\`\`json
{ "format": "${BUNDLE_FORMAT}", "version": ${version}, "quiz": { … }, "items": [ … ] }
\`\`\`

- \`version\` — \`${version}\` with a ${OWN_FIELD_TYPES.map((t) => `\`${t}\``).join(' or ')} question; \`${plain}\` without one, which older instances read too.
- \`quiz.title\` — required, at most ${quiz.title.maxLength} characters.
- \`quiz.description\` — optional, Markdown.
- \`quiz.language\` — the BCP 47 code of the quiz's language (\`en\`, \`fr\`, \`es\`, \`zh-TW\`…), or \`mul\` for several.
- \`items\` — the questions and slides, in playing order, at most ${jsonSchema(quizBundleSchema).properties.items.maxItems}.

## Questions

\`{ "kind": "question", "type": "…", "prompt": "…", … }\`

Every question:

- \`prompt\` — required, Markdown, at most ${q.prompt.maxLength} characters.
- \`timeLimitS\` — whole seconds, ${time.minimum} to ${time.maximum}; ${time.default} when left out.
- \`pointsMode\` — ${POINTS_MODES.map((m) => `\`${m}\` (${POINTS_TEXT[m]})`).join(', ')}; \`standard\` when left out.
- \`scoring\` — \`standard\` when left out; also ${scoring}.
- \`answerExplanation\` — optional, Markdown, shown at the reveal, at most ${branch(q.answerExplanation).maxLength} characters.

\`type\`, and what each one asks for:

${GUIDE_TYPES.map((t) => `- \`${t}\` — ${TYPE_GUIDES[t].rule}`).join('\n')}

- \`acceptedAnswers\` — ${q.acceptedAnswers.items.properties.text.minLength} to ${q.acceptedAnswers.items.properties.text.maxLength} characters each, at most ${q.acceptedAnswers.maxItems} (plain strings).
- \`numericTolerance\` — ${q.numericTolerance.minimum} or more.

## Options

\`{ "text": "…", "color": "…", "shape": "…", "isCorrect": true }\`

- \`text\` — Markdown, at most ${option.text.maxLength} characters.
- \`isCorrect\` — \`true\` on the correct ones; leave it out on the others.
- \`correctOrderIndex\` — ordering questions only.
${GUIDES.flatMap((g) => (g.fields ? `- ${g.fields}` : [])).join('\n')}
- \`color\` and \`shape\` go by position, never repeated within a question:

${palette}

## Slides

A page of information between questions:
\`{ "kind": "slide", "blocks": [ … ] }\`, with at least one block.

- \`{ "type": "heading", "id": "h1", "text": "…", "level": 1 }\` — at most ${heading.text.maxLength} characters; level 1 or 2.
- \`{ "type": "text", "id": "t1", "md": "…" }\` — Markdown, at most ${text.md.maxLength} characters.

Each \`id\` is unique within its slide, at most ${heading.id.maxLength} characters.

## Left out

A converted quiz carries no media and no layout: the author adds them in
QuizDock. Never write these fields (a zipped export carries them, with its files):

- the file: ${left(GUIDE_FIELDS.bundle.left)};
- \`quiz\`: ${left(GUIDE_FIELDS.quiz.left)};
- a question: ${left(GUIDE_FIELDS.question.left)};
- an option: ${left(GUIDE_FIELDS.option.left)};
- a slide: ${left(GUIDE_FIELDS.slide.left)}; block types ${left(GUIDE_FIELDS.block.left)};
- Markdown images (\`![…](…)\`) anywhere.

## Writing it

- Valid JSON: double quotes, no comments, no trailing commas.
- Markdown is read in prompts, options, explanations and slide text: a literal
  \`*\` or \`_\` is written \`\\\\*\` or \`\\\\_\` inside the JSON string.
- An invalid file is refused as a whole. An item outside the rules is named (counted
  from 1) with the field at fault; a file that is not a quiz at all is refused as such.
- A step not finished yet (no right answer ticked, a picture without its alt text)
  does not stop the import: the quiz arrives as a draft, the step marked unfinished.

## Checklist

Go through it before handing the file over: a time, a length or a count outside
these rules makes the whole import fail; the answers, if left unfinished, make a
draft to finish in the editor.

- [ ] Every \`timeLimitS\` is a whole number from ${time.minimum} to ${time.maximum}: a longer time is written ${time.maximum}.
- [ ] Every \`prompt\` has ${q.prompt.maxLength} characters at most, every option \`text\` ${option.text.maxLength}.
- [ ] Every question with options has ${OPTIONS_MIN} to ${OPTIONS_MAX} of them.
${GUIDES.map((g) => `- [ ] ${g.check}`).join('\n')}
- [ ] Option \`color\` and \`shape\` follow the positions listed under *Options*.
- [ ] No field from *Left out*, no Markdown image.

## Example

\`\`\`json
${JSON.stringify(guideExample(), null, 2)}
\`\`\`
`;
}
