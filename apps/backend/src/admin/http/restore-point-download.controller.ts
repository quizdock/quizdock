import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../auth/public.decorator';
import { RedisService } from '../../redis/redis.service';
import { restorePointsDir, ticketKey } from '../operations/restore-points.operations';
import { listPoints, writeArchive } from '../restore-points/restore-points';

/**
 * Where a restore point is downloaded (`restore-points.download` gives the
 * ticket): the browser follows a plain link, so a large archive streams to the
 * disk without passing through the page. The ticket is the right: issued to an
 * administrator by an audited operation, good once, for a minute.
 */
@ApiExcludeController()
@Public()
@Controller('admin/restore-points/download')
export class RestorePointDownloadController {
  constructor(private readonly redis: RedisService) {}

  @Get(':ticket')
  async download(@Param('ticket') ticket: string, @Res() res: Response): Promise<void> {
    const root = restorePointsDir();
    const name = /^[\w-]{20,64}$/.test(ticket) ? await this.redis.getdel(ticketKey(ticket)) : null;
    const point = root && name ? (await listPoints(root)).find((p) => p.name === name) : undefined;
    if (!root || !point) throw new NotFoundException({ code: 'restore_points.link_expired' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="quizdock-restore-point-${point.name}.zip"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    try {
      await writeArchive(root, point.name, point, res);
    } catch {
      // Headers are gone: the download breaks off, the browser says it failed.
      res.destroy();
    }
  }
}
