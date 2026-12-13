import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { ReorderItemsDto } from './dto/reorder-items.dto';
import { QuizStatus } from '@prisma/client';
import { type SlideContent, slideIssues } from './dto/slide-content.schema';
import { checkSlideMedia, slideMediaIds } from './slide-media';
import { slideData, slideStepCreate } from './slide-data';
import { requireQuiz } from '../quizzes/quiz-access';
import {
  isQuestionStep,
  placeSteps,
  quizSteps,
  type SlideView,
  SLIDE_TYPE,
  heldSequence,
  without,
} from '../steps/step-rows';
import { slideElements, slideLayoutColumns, slideStepColumns } from '../steps/step-writes';

/** A slide as the API gives it: its columns, without its media rows. */
export function toSlideOutput(slide: SlideView) {
  return without(slide, 'media', 'imageMedia', 'videoMedia', 'audioMedia');
}

/**
 * Slides (#7): steps without answers in the quiz's sequence (SPECIFICATIONS-STEP-MODEL),
 * read as anchored **before** a question (`beforeQuestionId`) or at the end (`null`).
 * A question's own `orderIndex` counts the questions only, so scoring, stats and
 * exports never see slides.
 */
@Injectable()
export class SlidesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /** Appends a slide at the very end of the quiz (after the last question). */
  async add(ownerId: string, quizId: string, dto: SlideContent) {
    await requireQuiz(this.prisma, quizId, ownerId);
    await this.assertPlayableIfReady(quizId, dto);
    await checkSlideMedia(this.prisma, ownerId, dto);
    // The last place, read and taken with the sequence held: two slides added at once
    // (a double click, two tabs) follow one another.
    const { id } = await this.prisma.$transaction(async (tx) => {
      await heldSequence(tx, quizId);
      const agg = await tx.step.aggregate({ where: { quizId }, _max: { orderIndex: true } });
      return tx.step.create({
        data: { quizId, ...slideStepCreate(dto, (agg._max.orderIndex ?? -1) + 1) },
        select: { id: true },
      });
    });
    return toSlideOutput(await this.slideView(id));
  }

  /** A slide as it reads now, anchored where it stands. */
  private async slideView(id: string): Promise<SlideView> {
    const { quizId } = await this.prisma.step.findUniqueOrThrow({
      where: { id },
      select: { quizId: true },
    });
    const { slides } = await quizSteps(this.prisma, quizId);
    return slides.find((s) => s.id === id)!;
  }

  async update(ownerId: string, slideId: string, dto: SlideContent) {
    const slide = await this.assertSlideOwned(ownerId, slideId);
    await this.assertPlayableIfReady(slide.quizId, dto);
    const held = slideMediaIds(slide);
    await checkSlideMedia(this.prisma, ownerId, dto, held);
    const data = slideData(dto);
    await this.prisma.step.update({
      where: { id: slideId },
      data: {
        ...slideStepColumns(data),
        ...slideLayoutColumns(data),
        elements: { deleteMany: {}, createMany: { data: slideElements(data) } },
      },
    });
    // What the slide no longer shows leaves with its file, unless something else holds it.
    await this.media.releaseUnused(held, slideMediaIds(data));
    return toSlideOutput(await this.slideView(slideId));
  }

  /** A ready quiz can be started at any time: a slide saved in it must show something. */
  private async assertPlayableIfReady(quizId: string, dto: SlideContent) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      select: { status: true },
    });
    if (quiz?.status === QuizStatus.ready && slideIssues(dto).length > 0) {
      throw new BadRequestException('slide.incomplete_in_ready_quiz');
    }
  }

  async remove(ownerId: string, slideId: string): Promise<void> {
    const slide = await this.assertSlideOwned(ownerId, slideId);
    await this.prisma.step.delete({ where: { id: slideId } });
    await this.media.releaseUnused(slideMediaIds(slide));
  }

  /** Rewrites the whole sequence: the steps take the order given. */
  async reorderItems(ownerId: string, quizId: string, dto: ReorderItemsDto) {
    await requireQuiz(this.prisma, quizId, ownerId);
    const { items } = dto;
    await this.prisma.$transaction(async (tx) => {
      // Checked against the sequence as it is held: a step added meanwhile is in it.
      const steps = await heldSequence(tx, quizId);
      const questionIds = new Set(steps.filter(isQuestionStep).map((q) => q.id));
      const slideIds = new Set(steps.filter((st) => st.type === SLIDE_TYPE).map((sl) => sl.id));
      if (items.length !== questionIds.size + slideIds.size) {
        throw new BadRequestException('quiz.reorder_incomplete');
      }
      const seen = new Set<string>();
      for (const it of items) {
        const known = it.kind === 'question' ? questionIds.has(it.id) : slideIds.has(it.id);
        if (!known || seen.has(it.id)) {
          throw new BadRequestException('quiz.item_not_in_quiz');
        }
        seen.add(it.id);
      }
      await placeSteps(
        tx,
        items.map((it) => it.id),
      );
    });
    const { slides: placed } = await quizSteps(this.prisma, quizId);
    return placed.map(toSlideOutput);
  }

  private async assertSlideOwned(ownerId: string, slideId: string) {
    const step = await this.prisma.step.findFirst({
      where: { id: slideId, quiz: { ownerId }, type: SLIDE_TYPE },
      select: { id: true },
    });
    if (!step) {
      throw new NotFoundException('slide.not_found');
    }
    return this.slideView(step.id);
  }
}
