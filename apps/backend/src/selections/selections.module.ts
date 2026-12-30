import { Module } from '@nestjs/common';
import { GameStateModule } from '../game/game-state.module';
import { MediaModule } from '../media/media.module';
import { SelectionsController } from './selections.controller';
import { SelectionsService } from './selections.service';

/** Selections (SPECIFICATIONS-SELECTION): named lists of quizzes, launched into a room. */
@Module({
  imports: [GameStateModule, MediaModule],
  controllers: [SelectionsController],
  providers: [SelectionsService],
})
export class SelectionsModule {}
