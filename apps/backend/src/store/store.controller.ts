import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { User } from '@prisma/client';
import type { Response } from 'express';
import { mediaHeaders } from '../media/media-response';
import { AllowAnyRole } from '../auth/allow-any-role.decorator';
import { AllowManager } from '../auth/allow-manager.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { Public } from '../auth/public.decorator';
import { QuizDto } from '../quizzes/dto/quiz.dto';
import { ShareTemplateDto } from './dto/share-template.dto';
import {
  InstalledQuizDto,
  StoreEntryDto,
  StorePlaceDto,
  TakeTemplateQueryDto,
} from './dto/store-entry.dto';
import { StorePreviewDto } from './dto/store-preview.dto';
import { InstalledSelectionDto } from './dto/store-selection.dto';
import { InstalledSelectionsService } from './installed-selections.service';
import { InstalledService } from './installed.service';
import { StoreService } from './store.service';

/** What a bundle's media are served as, by extension (the importer checks their bytes). */
const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
};

/**
 * The catalogue of shared templates (#39). Browsing is open to any signed-in
 * account; sharing, taking and withdrawing need the host privileges the global
 * guard already enforces.
 */
@ApiTags('store')
@Controller('store')
export class StoreController {
  constructor(
    private readonly store: StoreService,
    private readonly mine: InstalledService,
    private readonly mySelections: InstalledSelectionsService,
  ) {}

  @Get()
  @AllowAnyRole()
  @ApiOkResponse({ type: StoreEntryDto, isArray: true })
  list(): Promise<StoreEntryDto[]> {
    return this.store.list();
  }

  /** Shares one of the caller's `ready` quizzes as a template. */
  @Post()
  @ApiCreatedResponse({ type: StoreEntryDto })
  share(@CurrentUser() user: User, @Body() body: ShareTemplateDto): Promise<StoreEntryDto> {
    return this.store.share(user, body.quizId);
  }

  /** Where one of the caller's quizzes stands in this store. */
  @Get('of/:quizId')
  @ApiOkResponse({ type: StorePlaceDto })
  placeOf(@CurrentUser() user: User, @Param('quizId') quizId: string): Promise<StorePlaceDto> {
    return this.store.placeOf(user.id, quizId);
  }

  /** The store's quizzes the caller has already: installed, or their own. */
  @Get('installed')
  @ApiOkResponse({ type: InstalledQuizDto, isArray: true })
  installed(@CurrentUser() user: User): Promise<InstalledQuizDto[]> {
    return this.mine.list(user.id);
  }

  /** The store's selections the caller has already. */
  @Get('installed-selections')
  @ApiOkResponse({ type: InstalledSelectionDto, isArray: true })
  installedSelections(@CurrentUser() user: User): Promise<InstalledSelectionDto[]> {
    return this.mySelections.list(user.id);
  }

  /** Puts the store's present version in the place of an installed quiz left as it was; 409 otherwise. */
  @Post('installed/:quizId/update')
  @ApiCreatedResponse({ type: QuizDto })
  update(@CurrentUser() user: User, @Param('quizId') quizId: string) {
    return this.mine.update(user.id, quizId);
  }

  /** Ce que contient un modèle, avant d'en prendre une copie. */
  @Get(':id')
  @AllowAnyRole()
  @ApiOkResponse({ type: StorePreviewDto })
  preview(@Param('id') id: string): Promise<StorePreviewDto> {
    return this.store.preview(id);
  }

  /**
   * Un média du catalogue, pour la carte et l'aperçu (les bundles ne sont pas
   * servis tels quels). Public like `/media/:id`, and for the same reason: an
   * `<img>` sends no bearer token, and a template's id is a ULID nobody guesses.
   */
  @Get(':id/media/:name')
  @Public()
  @ApiOkResponse({ description: 'Contenu binaire du média.' })
  async media(
    @Param('id') id: string,
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const bytes = await this.store.readMedia(id, name);
    res.set({
      ...mediaHeaders(MEDIA_TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()]),
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(bytes);
  }

  /** Takes a copy: a new draft in the caller's own bank. */
  @Post(':id/take')
  @ApiCreatedResponse({ type: QuizDto })
  take(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Query() { another }: TakeTemplateQueryDto,
  ) {
    return this.store.take(user.id, id, another === 'true');
  }

  /** Withdraws an entry — its author, or an `admin` for any of them. */
  @Delete(':id')
  @AllowManager()
  withdraw(@CurrentUser() user: User, @Param('id') id: string): Promise<void> {
    return this.store.withdraw(user, id);
  }
}
