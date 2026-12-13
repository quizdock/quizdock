import { Prisma } from '@prisma/client';
import { slideBlocksOf, type SlideContent } from './dto/slide-content.schema';
import { slideElements, slideLayoutColumns, slideStepColumns } from '../steps/step-writes';

/**
 * A slide's content as columns, one way for every path that writes one: the
 * editor, an import, the samples. A new column is added here.
 */
export function slideData(dto: SlideContent) {
  // With a layout, its zones are what is written; its blocks are those the layout lays
  // out, kept beside so that every reader of blocks, a release before included, draws it.
  const layout = dto.layout || null;
  return {
    blocks: slideBlocksOf(dto) as Prisma.InputJsonValue,
    layout,
    zones: layout ? ((dto.zones ?? {}) as Prisma.InputJsonObject) : Prisma.DbNull,
    mediaId: dto.mediaId || null,
    gradient: dto.gradient ?? Prisma.JsonNull,
    backgroundStyle: dto.backgroundStyle ?? Prisma.JsonNull,
    imageMediaId: dto.imageMediaId || null,
    videoMediaId: dto.videoMediaId || null,
    mediaPosition: dto.mediaPosition,
    mediaStyle: dto.mediaStyle ?? Prisma.JsonNull,
    videoLoop: dto.videoLoop,
    videoSound: dto.videoSound,
    audioMediaId: dto.audioMediaId || null,
    waveformSize: dto.waveformSize,
    textTone: dto.textTone,
    textOutline: dto.textOutline,
    displayDelayS: dto.displayDelayS ?? null,
  };
}

/** Everything to create a slide at `orderIndex` as a step, with its elements. */
export function slideStepCreate(dto: SlideContent, orderIndex: number) {
  const columns = slideData(dto);
  return {
    orderIndex,
    ...slideStepColumns(columns),
    ...(columns.layout ? slideLayoutColumns(columns) : {}),
    elements: { createMany: { data: slideElements(columns) } },
  };
}
