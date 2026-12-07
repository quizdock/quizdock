import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { User } from '@prisma/client';
import type { Request, Response } from 'express';
import { clientAddress } from '../admin/http/outcome-http';
import {
  HostSeatService,
  SEAT_SESSION_TTL_S,
  type HostSeatState,
} from '../users/host-seat.service';
import { AllowAnyRole } from './allow-any-role.decorator';
import { CurrentUser } from './current-user.decorator';
import {
  ClaimHostSeatDto,
  HostSeatDto,
  HostSeatReleaseDto,
  UnlockHostSeatDto,
} from './dto/host-seat.dto';
import { cookieName, readOurCookie, SEAT_COOKIE, serializeCookie } from './oidc/session-cookie';
import { Public } from './public.decorator';
import { isOidcMode } from './auth-mode';

const toDto = (s: HostSeatState): HostSeatDto => ({
  holder: s.holder,
  expiresAt: s.expiresAt?.toISOString() ?? null,
  claimedAt: s.claimedAt?.toISOString() ?? null,
  locked: s.locked,
});

const seatSessionOf = (req: Request) => readOurCookie(req.headers.cookie, SEAT_COOKIE);

/** The seat session for this browser: unreadable by scripts, sent back by itself. */
function setSeatCookie(req: Request, res: Response, session: string): void {
  res.append(
    'Set-Cookie',
    serializeCookie(cookieName(SEAT_COOKIE, req.secure), session, {
      secure: req.secure,
      maxAgeS: SEAT_SESSION_TTL_S,
    }),
  );
}

function clearSeatCookie(req: Request, res: Response): void {
  for (const name of new Set([cookieName(SEAT_COOKIE, req.secure), SEAT_COOKIE])) {
    res.append('Set-Cookie', serializeCookie(name, '', { secure: req.secure, maxAgeS: 0 }));
  }
}

/**
 * Local-mode host seat (`AUTH_MODE=none`): who holds it, an explicit claim (the
 * SPA asks for confirmation first), optionally locked by a passphrase, the
 * passphrase given back on another browser, and a release (called on log out).
 */
@ApiTags('auth')
@Controller('auth/host-seat')
export class HostSeatController {
  constructor(private readonly seat: HostSeatService) {}

  @Public()
  @Get()
  @ApiOkResponse({ type: HostSeatDto })
  async state(): Promise<HostSeatDto> {
    if (isOidcMode()) return { holder: null, expiresAt: null, claimedAt: null, locked: false };
    return toDto(await this.seat.state());
  }

  @AllowAnyRole()
  @ApiBearerAuth()
  @Post('claim')
  @HttpCode(200)
  @ApiOkResponse({ type: HostSeatDto })
  @ApiConflictResponse({ description: 'host_seat.taken — another local user holds the seat.' })
  @ApiForbiddenResponse({
    description: "host_seat.locked — a locked seat's renewal from a browser without its session.",
  })
  async claim(
    @CurrentUser() user: User,
    @Body() dto: ClaimHostSeatDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HostSeatDto> {
    const { state, session } = await this.seat.claim(user, dto.expiresInMinutes ?? null, {
      passphrase: dto.passphrase ?? null,
      session: seatSessionOf(req),
    });
    if (session) setSeatCookie(req, res, session);
    return toDto(state);
  }

  @AllowAnyRole()
  @ApiBearerAuth()
  @Post('unlock')
  @HttpCode(200)
  @ApiOkResponse({ type: HostSeatDto })
  @ApiForbiddenResponse({
    description:
      'host_seat.not_holder — this name does not hold a locked seat; host_seat.wrong_passphrase.',
  })
  async unlock(
    @CurrentUser() user: User,
    @Body() dto: UnlockHostSeatDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HostSeatDto> {
    const session = await this.seat.unlock(user, dto.passphrase, clientAddress(req) ?? 'unknown');
    setSeatCookie(req, res, session);
    return toDto(await this.seat.state());
  }

  @AllowAnyRole()
  @ApiBearerAuth()
  @Post('release')
  @HttpCode(200)
  @ApiOkResponse({ type: HostSeatReleaseDto })
  async release(
    @CurrentUser() user: User,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HostSeatReleaseDto> {
    const released = await this.seat.release(user, seatSessionOf(req));
    clearSeatCookie(req, res);
    return { released };
  }
}
