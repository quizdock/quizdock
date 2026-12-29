import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { storeDetailsSchema } from '../dto/store-entry.dto';
import { storePreviewSchema } from '../dto/store-preview.dto';
export const communityEntrySchema = z.object({
  key: z.string(),
  /** The quiz's own id (`github.com/alice/world-capitals`), the same in every store. */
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
export class CommunityCatalogueDto extends createZodDto(
  z.object({
    enabled: z.boolean(),
    entries: z.array(communityEntrySchema),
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
