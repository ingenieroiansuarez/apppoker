import { PAYMENT_METHODS, type PaymentMethod, type Pesos } from './money';
import type { ExpensePayer } from './settlement';
import { countsTowardPot, type Transaction } from './transaction';

/**
 * Cuadre por cuenta (docs/03, regla 8 v2): movimiento neto de la noche en cada medio de pago.
 * No es el saldo total de la cuenta: el banquero puede tener plata propia en ella.
 */

export interface AccountPayout {
  /** Mismo signo que `payouts`: positivo, la banca paga; negativo, el jugador le paga a la banca. */
  readonly amount: Pesos;
  readonly method: PaymentMethod | null;
  readonly paidAt: number | null;
}

export interface AccountExpense {
  readonly amount: Pesos;
  readonly paidBy: ExpensePayer;
  readonly method: PaymentMethod;
}

export interface AccountDebtPayment {
  /** Mismo signo que la deuda: positivo, la banca le pagó al jugador; negativo, el jugador le pagó. */
  readonly amount: Pesos;
  readonly method: PaymentMethod;
}

export interface AccountInput {
  readonly transactions: readonly Transaction[];
  readonly payouts: readonly AccountPayout[];
  readonly expenses: readonly AccountExpense[];
  /** Deudas de noches anteriores pagadas o cobradas esta noche: van en una línea aparte. */
  readonly previousDebtPayments: readonly AccountDebtPayment[];
}

export interface AccountLine {
  readonly method: PaymentMethod;
  /** Entró por movimientos autorizados. */
  readonly collected: Pesos;
  /** Pagos hechos por la banca (incluido el de la casa). */
  readonly paidOut: Pesos;
  /** Gastos pagados por la banca. */
  readonly bankExpenses: Pesos;
  /** Pagos recibidos de jugadores que quedaron debiendo esta noche. */
  readonly received: Pesos;
  readonly net: Pesos;
}

export interface AccountReconciliation {
  /** Una línea por medio, en el orden de `PAYMENT_METHODS`. */
  readonly lines: readonly AccountLine[];
  readonly total: Pesos;
  /** Movimiento neto por deudas de noches anteriores, por medio. */
  readonly previousDebts: ReadonlyMap<PaymentMethod, Pesos>;
  readonly previousDebtsTotal: Pesos;
}

interface Totals {
  collected: number;
  paidOut: number;
  bankExpenses: number;
  received: number;
}

export function reconcileAccounts(input: AccountInput): AccountReconciliation {
  const totals = new Map<PaymentMethod, Totals>(
    PAYMENT_METHODS.map((method) => [
      method,
      { collected: 0, paidOut: 0, bankExpenses: 0, received: 0 },
    ]),
  );
  const at = (method: PaymentMethod): Totals => {
    const entry = totals.get(method);
    if (entry === undefined) throw new RangeError(`Medio de pago desconocido: ${method}`);
    return entry;
  };

  for (const tx of input.transactions.filter(countsTowardPot)) {
    at(tx.method).collected += tx.amount;
  }
  for (const payout of input.payouts) {
    if (payout.paidAt === null) continue;
    if (payout.method === null) {
      throw new RangeError('Un pago hecho debe tener medio de pago');
    }
    if (payout.amount >= 0) {
      at(payout.method).paidOut += payout.amount;
    } else {
      at(payout.method).received += -payout.amount;
    }
  }
  for (const expense of input.expenses) {
    if (expense.paidBy.kind === 'bank') {
      at(expense.method).bankExpenses += expense.amount;
    }
  }

  const lines = PAYMENT_METHODS.map((method): AccountLine => {
    const entry = at(method);
    return {
      method,
      ...entry,
      net: entry.collected - entry.paidOut - entry.bankExpenses + entry.received,
    };
  });

  const previousDebts = new Map<PaymentMethod, Pesos>();
  for (const payment of input.previousDebtPayments) {
    at(payment.method);
    previousDebts.set(payment.method, (previousDebts.get(payment.method) ?? 0) - payment.amount);
  }

  return {
    lines,
    total: lines.reduce((acc, line) => acc + line.net, 0),
    previousDebts,
    previousDebtsTotal: [...previousDebts.values()].reduce((acc, value) => acc + value, 0),
  };
}

/** Lo que la banca todavía debe (positivo) o le deben (negativo) por pagos sin hacer. */
export function pendingPayoutBalance(payouts: readonly AccountPayout[]): Pesos {
  return payouts
    .filter((payout) => payout.paidAt === null)
    .reduce((acc, payout) => acc + payout.amount, 0);
}
