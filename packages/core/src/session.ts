import { domainError, type DomainError } from './errors';
import { err, ok, type Result } from './result';
import { isUnresolved, type Transaction } from './transaction';

/**
 * Estado de una partida (docs/02, "Flujo del cierre"):
 * open → settling (se calculó la liquidación) → closed (finalizada, inmutable).
 */
export type SessionStatus = 'open' | 'settling' | 'closed';

/** Se aceptan movimientos y gastos solo con la partida abierta. */
export function requireOpen(status: SessionStatus): Result<void, DomainError> {
  return status === 'open' ? ok(undefined) : err(domainError('SESSION_NOT_OPEN', { status }));
}

/** Cerrar la mesa exige que no queden movimientos sin autorizar ni rechazar. */
export function startSettlement(
  status: SessionStatus,
  transactions: readonly Transaction[],
): Result<'settling', DomainError> {
  const open = requireOpen(status);
  if (!open.ok) return open;
  const pending = transactions.filter(isUnresolved).map((tx) => tx.id);
  if (pending.length > 0) {
    return err(domainError('SESSION_HAS_PENDING_TRANSACTIONS', { transactionIds: pending }));
  }
  return ok('settling');
}

export function finalizeSession(status: SessionStatus): Result<'closed', DomainError> {
  return status === 'settling'
    ? ok('closed')
    : err(domainError('SESSION_NOT_SETTLING', { status }));
}
