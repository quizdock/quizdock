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
import {
  InstalledSelectionDto,
  InstallSelectionDto,
  LocalSelectionDto,
  SelectionCopyDto,
  SelectionInstallDto,
} from './dto/store-selection.dto';
import { InstalledSelectionsService } from './installed-selections.service';
import { InstalledService } from './installed.service';
import { LocalSelectionsService } from './local-selections.service';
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
    private readonly selections: LocalSelectionsService,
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

  /** The selections the hosts here published. */
  @Get('selections')
  @AllowManager()
  @ApiOkResponse({ type: LocalSelectionDto, isArray: true })
  listSelections(@CurrentUser() user: User): Promise<LocalSelectionDto[]> {
    return this.selections.list(user.oidcSubject);
  }

  /** The picture of one of them; public for the reason a template's media are. */
  @Get('selections/:key/picture')
  @Public()
  @ApiOkResponse({ description: 'WebP.' })
  async selectionPicture(
    @Param('key') key: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { bytes, mime } = await this.selections.readPicture(key);
    res.set({ ...mediaHeaders(mime), 'Cache-Control': 'private, max-age=300' });
    return new StreamableFile(bytes);
  }

  /** Puts the caller's quizzes of a selection in a selection of their own; those they lack are named. */
  @Post('selections/:key/install')
  @ApiCreatedResponse({ type: SelectionInstallDto })
  installSelection(
    @CurrentUser() user: User,
    @Param('key') key: string,
    @Body() body: InstallSelectionDto,
  ) {
    return this.mySelections.install(user.id, key, body.another);
  }

  /** The caller's quizzes of a selection: changed by them or not, and where else they are. */
  @Get('selections/:key/copies')
  @ApiOkResponse({ type: SelectionCopyDto, isArray: true })
  copies(@CurrentUser() user: User, @Param('key') key: string) {
    return this.mySelections.copies(user.id, key);
  }

  /** Brings the caller's selection to the store's, once its quizzes are; 409 when they changed it. */
  @Post('selections/:key/update')
  @ApiCreatedResponse({ type: SelectionInstallDto })
  updateSelection(@CurrentUser() user: User, @Param('key') key: string) {
    return this.mySelections.update(user.id, key);
  }

  /** Takes one out of this server's store: its author, or an `admin`. Its quizzes stay there. */
  @Delete('selections/:key')
  @AllowManager()
  withdrawSelection(@CurrentUser() user: User, @Param('key') key: string): Promise<void> {
    return this.selections.withdraw(user, key);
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
