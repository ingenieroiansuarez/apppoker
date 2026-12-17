/**
 * Códigos estables de errores de negocio. La interfaz los traduce a español; nunca se muestran tal cual.
 */
export type DomainErrorCode =
  // Liquidación
  | 'NO_PLAYERS'
  | 'DUPLICATE_PLAYER'
  | 'UNKNOWN_PLAYER'
  | 'INVALID_AMOUNT'
  | 'MISSING_FINAL_CHIPS'
  | 'ZERO_FINAL_CHIPS'
  | 'PAYOUT_PERCENTAGES_NOT_100'
  | 'TOO_MANY_PAID_PLACES'
  | 'PLACE_DUPLICATED'
  | 'PLACE_MISSING'
  | 'PLACE_OUT_OF_RANGE'
  | 'EXPENSE_WITHOUT_SHARERS'
  // Movimientos
  | 'TRANSACTION_NOT_PENDING'
  | 'TRANSACTION_ALREADY_CONFIRMED'
  | 'TRANSACTION_MISSING_PHOTO'
  | 'TRANSACTION_NOT_CONFIRMED'
  | 'TRANSACTION_NOT_AUTHORIZED'
  | 'REASON_REQUIRED'
  // Partida
  | 'SESSION_NOT_OPEN'
  | 'SESSION_NOT_SETTLING'
  | 'SESSION_HAS_PENDING_TRANSACTIONS'
  // Reloj
  | 'CLOCK_NOT_STARTED'
  | 'CLOCK_ALREADY_STARTED'
  | 'CLOCK_NOT_RUNNING'
  | 'CLOCK_NOT_PAUSED'
  | 'INVALID_BLIND_STRUCTURE';

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;
}

export const domainError = (
  code: DomainErrorCode,
  details?: Readonly<Record<string, unknown>>,
): DomainError => (details === undefined ? { code } : { code, details });
