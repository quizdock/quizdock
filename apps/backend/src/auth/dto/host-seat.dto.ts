import { ApiProperty } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { SEAT_PASSPHRASE_MAX, SEAT_PASSPHRASE_MIN } from '../../users/seat-passphrase';

/** State of the local-mode host seat (`GET /auth/host-seat`). */
export class HostSeatDto {
  @ApiProperty({
    description:
      'Display name of the current seat holder, or null when the seat is free (always null in OIDC mode).',
    nullable: true,
    type: String,
  })
  holder!: string | null;

  @ApiProperty({
    description: 'When the seat frees itself automatically; null = no expiry (or free seat).',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  expiresAt!: string | null;

  @ApiProperty({
    description:
      'When the holder took or renewed the seat (lets a client renew for the same duration); null when free.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  claimedAt!: string | null;

  @ApiProperty({
    description:
      "Locked by a passphrase: the holder's name signs back in only with it (false when free).",
  })
  locked!: boolean;
}

/** Claim body: optional auto-expiry (5 min … 7 days), null/absent = no expiry. */
export const claimHostSeatSchema = z.object({
  expiresInMinutes: z
    .number()
    .int()
    .min(5)
    .max(7 * 24 * 60)
    .nullable()
    .optional(),
  /** Locks the seat: the holder's name then signs back in only with it. */
  passphrase: z.string().min(SEAT_PASSPHRASE_MIN).max(SEAT_PASSPHRASE_MAX).nullable().optional(),
});

export class ClaimHostSeatDto extends createZodDto(claimHostSeatSchema) {}

/** Unlock body: the passphrase of the locked seat its holder's name gives. */
export const unlockHostSeatSchema = z.object({
  passphrase: z.string().min(1).max(SEAT_PASSPHRASE_MAX),
});

export class UnlockHostSeatDto extends createZodDto(unlockHostSeatSchema) {}

/** Result of `POST /auth/host-seat/release`. */
export class HostSeatReleaseDto {
  @ApiProperty({ description: 'True when the caller held the seat and it is now free.' })
  released!: boolean;
}
