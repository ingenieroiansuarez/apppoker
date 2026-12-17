import type { DomainErrorCode } from '@poker/core';

/** Errores de negocio propios de los casos de uso (además de los de `core`). */
export type ApplicationErrorCode =
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'PIN_REQUIRED'
  | 'PIN_INVALID'
  | 'PIN_LOCKED'
  | 'PIN_FORMAT'
  | 'PLAYER_INACTIVE'
  | 'PLAYER_NOT_IN_SESSION'
  | 'PLAYER_ALREADY_IN_SESSION'
  | 'PLAYER_LEFT_SESSION'
  | 'PLAYER_NOT_LEFT'
  | 'PLAYER_BLOCKED'
  | 'PHOTO_ALREADY_USED'
  | 'CHIPS_EXCEED_IN_PLAY'
  | 'VOID_LATER_PURCHASES_FIRST'
  | 'PURCHASE_NOT_AVAILABLE'
  | 'PAYOUT_ALREADY_PAID'
  | 'HOUSE_PAYOUT_PENDING'
  | 'DEBT_ALREADY_SETTLED'
  | 'DEBT_PAYMENT_EXCEEDS_BALANCE';

export interface AppError {
  readonly code: DomainErrorCode | ApplicationErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;
}

export const appError = (
  code: ApplicationErrorCode,
  details?: Readonly<Record<string, unknown>>,
): AppError => (details === undefined ? { code } : { code, details });
