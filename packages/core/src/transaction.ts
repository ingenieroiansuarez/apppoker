import { domainError, type DomainError } from './errors';
import type { PaymentMethod, Pesos } from './money';
import { err, ok, type Result } from './result';

/** Entrada, recompra (o recarga en mesa libre) y add-on. */
export type TransactionKind = 'buy_in' | 'rebuy' | 'add_on';

/**
 * Estado de un movimiento (docs/02, "Flujo de una compra o recarga"). No se guarda: se deriva de las
 * fechas, así no puede quedar desincronizado.
 */
export type TransactionStatus = 'pending' | 'ready' | 'authorized' | 'rejected' | 'voided';

export interface Transaction {
  readonly id: string;
  readonly playerId: string;
  readonly kind: TransactionKind;
  readonly amount: Pesos;
  readonly chips: number;
  readonly method: PaymentMethod;
  /** SHA-256 de la foto del comprobante, o null si todavía no tiene. */
  readonly photoSha256: string | null;
  readonly createdAt: number;
  readonly confirmedAt: number | null;
  readonly authorizedAt: number | null;
  readonly rejectedAt: number | null;
  readonly voidedAt: number | null;
  /** Motivo del rechazo o de la anulación. */
  readonly reason: string | null;
}

export interface NewTransaction {
  readonly id: string;
  readonly playerId: string;
  readonly kind: TransactionKind;
  readonly amount: Pesos;
  readonly chips: number;
  readonly method: PaymentMethod;
  readonly photoSha256: string | null;
  readonly createdAt: number;
}

export function createTransaction(input: NewTransaction): Result<Transaction, DomainError> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    return err(domainError('INVALID_AMOUNT', { field: 'amount' }));
  }
  if (!Number.isSafeInteger(input.chips) || input.chips < 0) {
    return err(domainError('INVALID_AMOUNT', { field: 'chips' }));
  }
  return ok({
    ...input,
    confirmedAt: null,
    authorizedAt: null,
    rejectedAt: null,
    voidedAt: null,
    reason: null,
  });
}

export function transactionStatus(tx: Transaction): TransactionStatus {
  if (tx.voidedAt !== null) return 'voided';
  if (tx.rejectedAt !== null) return 'rejected';
  if (tx.authorizedAt !== null) return 'authorized';
  if (tx.photoSha256 !== null && tx.confirmedAt !== null) return 'ready';
  return 'pending';
}

/** Un movimiento sin resolver bloquea al jugador (docs/01, "Regla de bloqueo"). */
export function isUnresolved(tx: Transaction): boolean {
  const status = transactionStatus(tx);
  return status === 'pending' || status === 'ready';
}

/** Solo los movimientos autorizados cuentan para la plata (docs/03, "Definiciones"). */
export function countsTowardPot(tx: Transaction): boolean {
  return transactionStatus(tx) === 'authorized';
}

/**
 * Fichas que siguen en la mesa: las de los movimientos que cuentan menos las anotadas a quienes ya se
 * fueron (docs/03, "Control en la mesa"). Nadie se puede ir con más que esto.
 */
export function chipsInPlay(
  transactions: readonly Transaction[],
  departedChips: readonly number[],
): number {
  const bought = transactions.filter(countsTowardPot).reduce((sum, tx) => sum + tx.chips, 0);
  return bought - departedChips.reduce((sum, chips) => sum + chips, 0);
}

export function isPlayerBlocked(playerId: string, transactions: readonly Transaction[]): boolean {
  return transactions.some((tx) => tx.playerId === playerId && isUnresolved(tx));
}

function requireUnresolved(tx: Transaction): Result<Transaction, DomainError> {
  return isUnresolved(tx) ? ok(tx) : err(domainError('TRANSACTION_NOT_PENDING', { id: tx.id }));
}

function normalizeReason(reason: string): string | null {
  const trimmed = reason.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function attachPhoto(
  tx: Transaction,
  photoSha256: string,
): Result<Transaction, DomainError> {
  const checked = requireUnresolved(tx);
  if (!checked.ok) return checked;
  return ok({ ...tx, photoSha256 });
}

/** El jugador confirma el movimiento (con su PIN, validado fuera de core). */
export function confirmTransaction(tx: Transaction, at: number): Result<Transaction, DomainError> {
  const checked = requireUnresolved(tx);
  if (!checked.ok) return checked;
  if (tx.confirmedAt !== null) {
    return err(domainError('TRANSACTION_ALREADY_CONFIRMED', { id: tx.id }));
  }
  return ok({ ...tx, confirmedAt: at });
}

/** No se autoriza sin foto ni sin la confirmación del jugador. */
export function authorizeTransaction(
  tx: Transaction,
  at: number,
): Result<Transaction, DomainError> {
  const checked = requireUnresolved(tx);
  if (!checked.ok) return checked;
  if (tx.photoSha256 === null) {
    return err(domainError('TRANSACTION_MISSING_PHOTO', { id: tx.id }));
  }
  if (tx.confirmedAt === null) {
    return err(domainError('TRANSACTION_NOT_CONFIRMED', { id: tx.id }));
  }
  return ok({ ...tx, authorizedAt: at });
}

/**
 * Mesa sencilla (docs/03): el banquero autoriza al registrar, sin foto y sin el PIN del jugador. Que la
 * mesa sea sencilla lo valida quien llama.
 */
export function authorizeWithoutProof(
  tx: Transaction,
  at: number,
): Result<Transaction, DomainError> {
  const checked = requireUnresolved(tx);
  if (!checked.ok) return checked;
  return ok({ ...tx, authorizedAt: at });
}

export function rejectTransaction(
  tx: Transaction,
  at: number,
  reason: string,
): Result<Transaction, DomainError> {
  const checked = requireUnresolved(tx);
  if (!checked.ok) return checked;
  const cleanReason = normalizeReason(reason);
  if (cleanReason === null) return err(domainError('REASON_REQUIRED'));
  return ok({ ...tx, rejectedAt: at, reason: cleanReason });
}

/**
 * Anula un movimiento autorizado que se registró mal (docs/03 v2).
 * Que la partida siga abierta lo valida quien llama.
 */
export function voidTransaction(
  tx: Transaction,
  at: number,
  reason: string,
): Result<Transaction, DomainError> {
  if (transactionStatus(tx) !== 'authorized') {
    return err(domainError('TRANSACTION_NOT_AUTHORIZED', { id: tx.id }));
  }
  const cleanReason = normalizeReason(reason);
  if (cleanReason === null) return err(domainError('REASON_REQUIRED'));
  return ok({ ...tx, voidedAt: at, reason: cleanReason });
}
