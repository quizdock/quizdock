import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { storeDetailsSchema } from '../dto/store-entry.dto';
import { storePreviewSchema } from '../dto/store-preview.dto';
export const communityEntrySchema = z.object({
  key: z.string(),
  /** The quiz's own address (`github.com/alice/quizzes/world-capitals`), the same in every store. */
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  language: z.string(),
  tags: z.array(z.string()),
  ...storeDetailsSchema.shape,
  license: z.string(),
  questionCount: z.number().int(),
  author: z.string(),
  registry: z.string(),
  source: z.string(),
  homepage: z.string().nullable(),
  /** Where its files are read on its author's forge: its folder, else their collection. */
  page: z.string().nullable(),
  /** Its file, as its author publishes it. */
  download: z.string(),
  reportUrl: z.string().nullable(),
  updatedAt: z.string().nullable(),
  size: z.number().int(),
  /** Which version of the quiz this is: another one once its author publishes again. */
  version: z.string(),
  /** Its number, when the store says it: comparable with a shipped quiz's `revision`. */
  revision: z.number().int().nullable(),
  /** Whether its author published a picture of it, served by `…/picture`. */
  picture: z.boolean(),
  /** Its likes, one's own included; null when its store counts none. */
  likes: z
    .object({
      /** 0 is never shown. */
      count: z.number().int().min(0),
      mine: z.boolean(),
    })
    .nullable()
    .default(null),
});
export type CommunityLikes = NonNullable<z.infer<typeof communityEntrySchema>['likes']>;
export class CommunityLikesDto extends createZodDto(
  z.object({ count: z.number().int().min(0), mine: z.boolean() }),
) {}
/** A selection of a store: a list of quizzes named by their addresses, never a copy of them. */
export const communitySelectionSchema = z.object({
  key: z.string(),
  /** Its own address (`github.com/alice/quizzes/selections/european-tour`). */
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  /** The language it is presented in; its quizzes have theirs. */
  language: z.string(),
  author: z.string(),
  source: z.string(),
  /** Where its file is read on its author's forge: its folder, else their collection. */
  page: z.string().nullable(),
  reportUrl: z.string().nullable(),
  updatedAt: z.string().nullable(),
  /** Which version of it this is: another one once it says something else. */
  version: z.string(),
  /** That version's number, when its store says it. */
  revision: z.number().int().nullable(),
  /** Whether its author published a picture of it, served by `…/picture`. */
  picture: z.boolean(),
  quizzes: z.array(
    z.object({ id: z.string(), mode: z.enum(['manual', 'auto']), autoStart: z.boolean() }),
  ),
});
export class CommunityCatalogueDto extends createZodDto(
  z.object({
    enabled: z.boolean(),
    entries: z.array(communityEntrySchema),
    selections: z.array(communitySelectionSchema),
    unavailable: z.array(z.string()),
  }),
) {}
export class CommunityTakeDto extends createZodDto(
  z.object({
    key: z.string().regex(/^[a-f0-9]{64}$/),
    /** A new copy beside the one already installed. */
    another: z.boolean().optional(),
  }),
) {}
export class CommunityPreviewDto extends createZodDto(
  communityEntrySchema.merge(
    storePreviewSchema.pick({
      questions: true,
      slides: true,
      media: true,
      invalid: true,
      coverUrl: true,
      slideCount: true,
    }),
  ),
) {}
