import { Module } from '@nestjs/common';
import { QuizzesModule } from '../quizzes/quizzes.module';
import { StoreController } from './store.controller';
import { MediaModule } from '../media/media.module';
import { InstalledSelectionsService } from './installed-selections.service';
import { InstalledService } from './installed.service';
import { LocalSelectionsService } from './local-selections.service';
import { SelectionPublicationController } from './selection-publication.controller';
import { SelectionPublicationService } from './selection-publication.service';
import { StoreService } from './store.service';

import { CommunityController } from './community/community.controller';
import { CommunityService } from './community/community.service';
import { LikesService } from './community/likes.service';

@Module({
  imports: [QuizzesModule, MediaModule],
  controllers: [StoreController, CommunityController, SelectionPublicationController],
  providers: [
    StoreService,
    CommunityService,
    InstalledService,
    InstalledSelectionsService,
    LocalSelectionsService,
    SelectionPublicationService,
    LikesService,
  ],
  exports: [StoreService],
})
export class StoreModule {}
