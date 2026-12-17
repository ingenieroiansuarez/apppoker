import type { PaymentMethod, Pesos } from '../money';
import type { Transaction, TransactionKind } from '../transaction';

let counter = 0;

/** Movimiento ya autorizado, para armar escenarios de prueba. */
export function authorized(
  playerId: string,
  amount: Pesos,
  method: PaymentMethod = 'cash',
  kind: TransactionKind = 'buy_in',
  chips = 0,
): Transaction {
  counter += 1;
  return {
    id: `tx-${String(counter)}`,
    playerId,
    kind,
    amount,
    chips,
    method,
    photoSha256: 'f'.repeat(64),
    createdAt: counter,
    confirmedAt: counter,
    authorizedAt: counter,
    rejectedAt: null,
    voidedAt: null,
    reason: null,
  };
}

/** Movimiento recién creado, sin foto ni confirmación. */
export function pending(playerId: string, amount: Pesos, id = 'tx-pending'): Transaction {
  return {
    id,
    playerId,
    kind: 'rebuy',
    amount,
    chips: 0,
    method: 'nequi',
    photoSha256: null,
    createdAt: 1,
    confirmedAt: null,
    authorizedAt: null,
    rejectedAt: null,
    voidedAt: null,
    reason: null,
  };
}
