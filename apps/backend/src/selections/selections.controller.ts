import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { User } from '@prisma/client';
import type { Response } from 'express';
import { FileUpload } from '../common/file-upload.interceptor';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  CreateSelectionDto,
  SelectionDetailDto,
  SelectionDto,
  SelectionFromRoomDto,
  SelectionLaunchDto,
  UpdateSelectionDto,
} from './dto/selection.dto';
import { SelectionExportDto, SelectionPublicationDto } from './dto/selection-publication.dto';
import { PREVIEW_MAX_BYTES, SelectionPublicationService } from './selection-publication.service';
import { SelectionsService } from './selections.service';

/**
 * Selections (SPECIFICATIONS-SELECTION): a host's named lists of quizzes, launched
 * into a room in one go. Shared ones are read, launched and copied by the others.
 */
@ApiTags('selections')
@ApiBearerAuth()
@Controller('selections')
export class SelectionsController {
  constructor(
    private readonly selections: SelectionsService,
    private readonly publication: SelectionPublicationService,
  ) {}

  @Get()
  @ApiOkResponse({ type: SelectionDto, isArray: true })
  list(@CurrentUser() user: User): Promise<SelectionDto[]> {
    return this.selections.list(user.id);
  }

  @Post()
  @ApiCreatedResponse({ type: SelectionDetailDto })
  create(@CurrentUser() user: User, @Body() dto: CreateSelectionDto): Promise<SelectionDetailDto> {
    return this.selections.create(user.id, dto);
  }

  /** *Save as a selection*: the quizzes a room played, live (`pin`) or archived (`roomId`). */
  @Post('from-room')
  @ApiCreatedResponse({ type: SelectionDetailDto })
  fromRoom(
    @CurrentUser() user: User,
    @Body() dto: SelectionFromRoomDto,
  ): Promise<SelectionDetailDto> {
    return this.selections.fromRoom(user.id, dto);
  }

  @Get(':id')
  @ApiOkResponse({ type: SelectionDetailDto })
  get(@CurrentUser() user: User, @Param('id') id: string): Promise<SelectionDetailDto> {
    return this.selections.get(user.id, id);
  }

  @Put(':id')
  @ApiOkResponse({ type: SelectionDetailDto })
  update(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: UpdateSelectionDto,
  ): Promise<SelectionDetailDto> {
    return this.selections.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: User, @Param('id') id: string): Promise<void> {
    return this.selections.remove(user.id, id);
  }

  /** *Create a selection from this*: the caller's own, on the same quizzes. */
  @Post(':id/duplicate')
  @ApiCreatedResponse({ type: SelectionDetailDto })
  duplicate(@CurrentUser() user: User, @Param('id') id: string): Promise<SelectionDetailDto> {
    return this.selections.duplicate(user.id, id);
  }

  /** By what the community store would know its quizzes, before its file is made (its owner only). */
  @Get(':id/publication')
  @ApiOkResponse({ type: SelectionPublicationDto })
  publicationReport(
    @CurrentUser() user: User,
    @Param('id') id: string,
  ): Promise<SelectionPublicationDto> {
    return this.publication.report(id, user.id);
  }

  /** The file to deposit in one's collection: `selection.json` and its picture. */
  @Post(':id/publication/export')
  @HttpCode(200)
  @ApiConsumes('multipart/form-data')
  @ApiProduces('application/zip')
  @ApiOkResponse({
    description: 'Zip (selection.json + preview.webp), named after its short name.',
  })
  @UseInterceptors(FileUpload('preview', () => PREVIEW_MAX_BYTES, 'publication.preview'))
  async publicationExport(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() { language, fromStore }: SelectionExportDto,
    @Res({ passthrough: true }) res: Response,
    @UploadedFile() preview?: { buffer: Buffer },
  ): Promise<StreamableFile> {
    const { filename, zip } = await this.publication.export(id, user.id, {
      language,
      fromStore: fromStore?.split(',') ?? [],
      preview: preview?.buffer,
    });
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    return new StreamableFile(zip);
  }

  /** Its launches compared, from their archived sessions (its owner only). */
  @Get(':id/launches')
  @ApiOkResponse({ type: SelectionLaunchDto, isArray: true })
  launches(@CurrentUser() user: User, @Param('id') id: string): Promise<SelectionLaunchDto[]> {
    return this.selections.launches(user.id, id);
  }
}
