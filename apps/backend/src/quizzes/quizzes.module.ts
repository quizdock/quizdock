import { ThemesModule } from '../themes/themes.module';
import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { HistoryController } from './history.controller';
import { QuizzesController } from './quizzes.controller';
import { QuizPortableService } from './portable/quiz-portable.service';
import { QuizPublicationService } from './portable/quiz-publication.service';
import { QuizQtiExportService } from './portable/quiz-qti-export.service';
import { QuizzesService } from './quizzes.service';
import { HomeSamplesService } from './samples/home-samples.service';
import { SampleQuizzesService } from './samples/sample-quizzes.service';

import { QuizValidationController } from './quiz-validation.controller';

@Module({
  imports: [MediaModule, ThemesModule],
  controllers: [QuizValidationController, QuizzesController, HistoryController],
  providers: [
    QuizzesService,
    SampleQuizzesService,
    HomeSamplesService,
    QuizPortableService,
    QuizPublicationService,
    QuizQtiExportService,
  ],
  exports: [SampleQuizzesService, QuizPortableService, QuizzesService],
})
export class QuizzesModule {}
