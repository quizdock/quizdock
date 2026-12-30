import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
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
import { CurrentUser } from '../auth/current-user.decorator';
import { FileUpload } from '../common/file-upload.interceptor';
import {
  LocalPublicationDto,
  SelectionExportDto,
  SelectionPublicationDto,
} from './dto/selection-publication.dto';
import { PREVIEW_MAX_BYTES, SelectionPublicationService } from './selection-publication.service';

const Preview = () => FileUpload('preview', () => PREVIEW_MAX_BYTES, 'publication.preview');
type File = { buffer: Buffer } | undefined;
const said = ({ language, fromStore }: SelectionExportDto, preview: File) => ({
  language,
  fromStore: fromStore?.split(',') ?? [],
  preview: preview?.buffer,
});

/** Publishing a selection (SPECIFICATIONS-STORE-SELECTIONS §6), here or for the community store: its owner's only. */
@ApiTags('selection-publication')
@ApiBearerAuth()
@Controller('selections/:id/publication')
export class SelectionPublicationController {
  constructor(private readonly publication: SelectionPublicationService) {}

  /** Where it is published, and by what a store would know each of its quizzes. */
  @Get()
  @ApiOkResponse({ type: SelectionPublicationDto })
  report(@CurrentUser() user: User, @Param('id') id: string): Promise<SelectionPublicationDto> {
    return this.publication.report(id, user.id);
  }

  /** Publishes it in this server's store, its owner's quizzes not there yet with it. */
  @Post('here')
  @ApiConsumes('multipart/form-data')
  @ApiCreatedResponse({ type: LocalPublicationDto })
  @UseInterceptors(Preview())
  here(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: SelectionExportDto,
    @UploadedFile() preview?: { buffer: Buffer },
  ): Promise<LocalPublicationDto> {
    return this.publication.publishHere(id, user, said(body, preview));
  }

  /** The file to deposit in one's collection: `selection.json` and its picture. */
  @Post('export')
  @HttpCode(200)
  @ApiConsumes('multipart/form-data')
  @ApiProduces('application/zip')
  @ApiOkResponse({
    description: 'Zip (selection.json + preview.webp), named after its short name.',
  })
  @UseInterceptors(Preview())
  async export(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: SelectionExportDto,
    @Res({ passthrough: true }) res: Response,
    @UploadedFile() preview?: { buffer: Buffer },
  ): Promise<StreamableFile> {
    const { filename, zip } = await this.publication.export(id, user.id, said(body, preview));
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    return new StreamableFile(zip);
  }

  /** Forgets that it was published in the community store; its collection is not touched. */
  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse()
  forget(@CurrentUser() user: User, @Param('id') id: string): Promise<void> {
    return this.publication.forget(id, user.id);
  }
}
