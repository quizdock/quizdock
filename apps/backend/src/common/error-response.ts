import { HttpException, HttpStatus, PayloadTooLargeException } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { Prisma } from '@prisma/client';
import { ZodValidationException } from 'nestjs-zod';
import { uploadCeiling } from '../media/media.config';

/**
 * Corps d'erreur **tokenisé** (ADR 0001) : le backend n'expose que des codes
 * domaine stables, jamais de texte destiné à l'utilisateur. Le client résout le
 * libellé via son dictionnaire i18n.
 *
 * - `code` : code domaine (`session.not_found`, `quiz.transition_forbidden`, `validation`…).
 * - `params` : valeurs d'interpolation pour les codes paramétrés.
 * - `errors` : détail par champ d'une validation (code Zod générique, ou code domaine
 *   d'une règle métier), le champ gardé pour que l'éditeur le montre sous lui.
 */
export interface ErrorBody {
  code: string;
  params?: Record<string, string | number>;
  /** What an import left out, item by item, when nothing could come in (`import.qti_empty`). */
  left?: unknown[];
  errors?: { field: string; code: string }[];
}

/**
 * Database errors a user can cause, with their meaning: the row is gone (deleted
 * meanwhile), taken (two saves at once), or points at something gone.
 */
const PRISMA_ERRORS: Record<string, { status: number; code: string }> = {
  P2025: { status: HttpStatus.NOT_FOUND, code: 'record.not_found' },
  P2002: { status: HttpStatus.CONFLICT, code: 'record.conflict' },
  P2003: { status: HttpStatus.BAD_REQUEST, code: 'record.invalid_reference' },
};

/** A domain error code: dotted lowercase words (`media.video_with_audio`). */
const DOMAIN_CODE = /^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/;

/** Lit le code (+ params) porté par le payload d'une exception applicative. */
function fromPayload(payload: unknown): ErrorBody {
  if (typeof payload === 'string') return { code: payload };
  if (payload && typeof payload === 'object') {
    const o = payload as Record<string, unknown>;
    // Forme paramétrée : throw new BadRequestException({ code, params })
    if (typeof o.code === 'string') {
      return {
        code: o.code,
        params: o.params as ErrorBody['params'],
        ...(Array.isArray(o.left) ? { left: o.left } : {}),
      };
    }
    // Forme Nest par défaut { statusCode, message, error } : le code voyage dans `message`.
    if (typeof o.message === 'string') return { code: o.message };
  }
  return { code: 'error' };
}

/**
 * Normalise n'importe quelle exception (HTTP, WS, validation Zod) en
 * `{ status, body }` tokenisé, consommé par les filtres REST et WebSocket.
 */
export function toErrorResponse(exception: unknown): { status: number; body: ErrorBody } {
  if (exception instanceof ZodValidationException) {
    const issues =
      (
        exception.getResponse() as {
          errors?: { code: string; message?: string; path: (string | number)[] }[];
        }
      ).errors ?? [];
    // A rule of the domain written as a refinement (`media.video_with_audio`)
    // carries its own code: it says more than a generic `custom` field error.
    // A business rule answers with its own code; every issue keeps the field it is about.
    const codeOf = (i: (typeof issues)[number]) =>
      i.code === 'custom' && DOMAIN_CODE.test(i.message ?? '') ? (i.message as string) : i.code;
    const domain = issues.map(codeOf).find((c) => DOMAIN_CODE.test(c));
    return {
      status: exception.getStatus(),
      body: {
        code: domain ?? 'validation',
        errors: issues.map((i) => ({ field: i.path.join('.') || '_', code: codeOf(i) })),
      },
    };
  }
  if (exception instanceof HttpException) {
    const body = fromPayload(exception.getResponse());
    // Multer stops a stream past the largest limit with its own English message.
    if (exception instanceof PayloadTooLargeException && body.code === 'File too large') {
      const max = uploadCeiling();
      return {
        status: exception.getStatus(),
        body: { code: 'media.file_too_large', params: { max, maxMb: Math.floor(max / 1048576) } },
      };
    }
    return { status: exception.getStatus(), body };
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const known = PRISMA_ERRORS[exception.code];
    if (known) return { status: known.status, body: { code: known.code } };
  }
  if (exception instanceof WsException) {
    return { status: HttpStatus.BAD_REQUEST, body: fromPayload(exception.getError()) };
  }
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: { code: 'internal' } };
}
