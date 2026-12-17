import { err, ok, requireOpen, type PaymentMethod } from '@poker/core';
import { appError } from '../errors';
import type { Debt, DebtPayment } from '../model';
import type { Dependencies } from '../ports';
import { audit, BANKER, inTransaction, loadSession, notFound, type AppResult } from './support';

export interface DebtBalance {
  readonly debt: Debt;
  readonly paid: number;
  /** Lo que falta, con el signo de la deuda. 0 = saldada. */
  readonly balance: number;
}

/** Deudas con saldo pendiente (docs/01, "Deudas entre noches"). */
export function listOpenDebts(deps: Dependencies): Promise<DebtBalance[]> {
  return deps.uow.run(async (repos) => {
    const balances: DebtBalance[] = [];
    for (const debt of await repos.debts.list()) {
      const paid = (await repos.debtPayments.listByDebt(debt.id)).reduce(
        (acc, p) => acc + p.amount,
        0,
      );
      if (paid !== debt.amount) balances.push({ debt, paid, balance: debt.amount - paid });
    }
    return balances;
  });
}

/**
 * Registra el pago (total o parcial) de una deuda. Solo inserta: la partida de origen sigue cerrada.
 * Si se paga durante otra partida, entra en el cuadre de esa noche (docs/03, regla 8 v2).
 */
export function payDebt(
  deps: Dependencies,
  input: {
    readonly debtId: string;
    readonly amount: number;
    readonly method: PaymentMethod;
    readonly sessionId: string | null;
  },
): Promise<AppResult<DebtPayment>> {
  return inTransaction(deps, async (tx) => {
    const debt = await tx.repos.debts.get(input.debtId);
    if (debt === null) return notFound('debt', input.debtId);
    if (input.sessionId !== null) {
      const session = await loadSession(tx, input.sessionId);
      if (!session.ok) return session;
      const open = requireOpen(session.value.status);
      if (!open.ok) return open;
    }
    const paid = (await tx.repos.debtPayments.listByDebt(debt.id)).reduce(
      (acc, p) => acc + p.amount,
      0,
    );
    const balance = debt.amount - paid;
    if (balance === 0) return err(appError('DEBT_ALREADY_SETTLED', { id: debt.id }));
    const sameSign = Math.sign(input.amount) === Math.sign(balance);
    if (!Number.isSafeInteger(input.amount) || !sameSign) {
      return err(appError('INVALID_INPUT', { field: 'amount' }));
    }
    if (Math.abs(input.amount) > Math.abs(balance)) {
      return err(appError('DEBT_PAYMENT_EXCEEDS_BALANCE', { balance }));
    }
    const payment: DebtPayment = {
      id: deps.ids.next(),
      debtId: debt.id,
      sessionId: input.sessionId,
      amount: input.amount,
      method: input.method,
      paidAt: tx.now,
    };
    await tx.repos.debtPayments.insert(payment);
    await audit(tx, BANKER, 'debt.payment', { type: 'debt', id: debt.id }, { balance }, payment);
    return ok(payment);
  });
}
