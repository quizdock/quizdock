import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { User } from '@prisma/client';
import { CurrentUser } from '../../auth/current-user.decorator';
import type { Response } from 'express';
import { mediaHeaders } from '../../media/media-response';
import { QuizDto } from '../../quizzes/dto/quiz.dto';
import { CommunityService } from './community.service';
import {
  CommunityCatalogueDto,
  CommunityLikesDto,
  CommunityPreviewDto,
  CommunityTakeDto,
} from './community.dto';
import { LikesService } from './likes.service';
import {
  InstallSelectionDto,
  SelectionCopyDto,
  SelectionInstallDto,
} from '../dto/store-selection.dto';
import { InstalledSelectionsService } from '../installed-selections.service';
@ApiTags('community-store')
@Controller('community-store')
export class CommunityController {
  constructor(
    private readonly store: CommunityService,
    private readonly likes: LikesService,
    private readonly selections: InstalledSelectionsService,
  ) {}
  @Get()
  @ApiOkResponse({ type: CommunityCatalogueDto })
  list(@CurrentUser() user: User) {
    return this.likes.list(user.id);
  }
  @Get(':key')
  @ApiOkResponse({ type: CommunityPreviewDto })
  preview(@CurrentUser() user: User, @Param('key') key: string) {
    return this.likes.preview(user.id, key);
  }
  /** The host likes this quiz: counted by its store, once. */
  @Put(':key/like')
  @ApiOkResponse({ type: CommunityLikesDto })
  like(@CurrentUser() user: User, @Param('key') key: string) {
    return this.likes.like(user.id, key);
  }
  @Delete(':key/like')
  @ApiOkResponse({ type: CommunityLikesDto })
  withdrawLike(@CurrentUser() user: User, @Param('key') key: string) {
    return this.likes.withdraw(user.id, key);
  }
  @Get(':key/picture')
  @ApiOkResponse({ description: "The picture the quiz's author published, WebP or PNG." })
  async picture(
    @Param('key') key: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { bytes, mime } = await this.store.readPicture(key);
    res.set({ ...mediaHeaders(mime), 'Cache-Control': 'private, max-age=300' });
    return new StreamableFile(bytes);
  }
  @Get(':key/media/:name')
  @ApiOkResponse({ description: 'Verified media from the cached community bundle.' })
  async media(
    @Param('key') key: string,
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { bytes, mime } = await this.store.readMedia(key, name);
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
    return this.selections.install(user.id, key, body.another);
  }
  /** The caller's quizzes of a selection: changed by them or not, and where else they are. */
  @Get('selections/:key/copies')
  @ApiOkResponse({ type: SelectionCopyDto, isArray: true })
  copies(@CurrentUser() user: User, @Param('key') key: string) {
    return this.selections.copies(user.id, key);
  }
  /** Brings the caller's selection to the store's, once its quizzes are; 409 when they changed it. */
  @Post('selections/:key/update')
  @ApiCreatedResponse({ type: SelectionInstallDto })
  updateSelection(@CurrentUser() user: User, @Param('key') key: string) {
    return this.selections.update(user.id, key);
  }
  @Post('take')
  @ApiCreatedResponse({ type: QuizDto })
  take(@CurrentUser() user: User, @Body() body: CommunityTakeDto) {
    return this.store.take(user.id, body.key, body.another);
  }
}
