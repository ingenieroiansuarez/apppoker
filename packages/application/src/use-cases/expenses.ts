import {
  err,
  isSha256Hex,
  ok,
  requireOpen,
  type ExpensePayer,
  type PaymentMethod,
} from '@poker/core';
import { appError } from '../errors';
import type { Expense } from '../model';
import type { Dependencies } from '../ports';
import {
  audit,
  BANKER,
  inTransaction,
  loadSession,
  positivePesos,
  requiredText,
  type AppResult,
} from './support';

export interface RecordExpenseInput {
  readonly sessionId: string;
  readonly description: string;
  readonly amount: number;
  readonly paidBy: ExpensePayer;
  readonly method: PaymentMethod;
  readonly photoSha256: string | null;
  /**
   * Quiénes lo comparten. Si es null, los jugadores sentados en ese momento (docs/06 #13): quien ya
   * se fue no paga lo que se pidió después.
   */
  readonly sharedBy: readonly string[] | null;
}

export function recordExpense(
  deps: Dependencies,
  input: RecordExpenseInput,
): Promise<AppResult<Expense>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const open = requireOpen(session.value.status);
    if (!open.ok) return open;
    const description = requiredText(input.description, 'description');
    if (!description.ok) return description;
    const amount = positivePesos(input.amount, 'amount');
    if (!amount.ok) return amount;
    if (input.photoSha256 !== null && !isSha256Hex(input.photoSha256)) {
      return err(appError('INVALID_INPUT', { field: 'photoSha256' }));
    }

    const seated = await tx.repos.sessionPlayers.listBySession(input.sessionId);
    const inSession = new Set(seated.map((sp) => sp.playerId));
    const sharedBy =
      input.sharedBy ?? seated.filter((sp) => sp.leftAt === null).map((sp) => sp.playerId);
    if (sharedBy.length === 0 || new Set(sharedBy).size !== sharedBy.length) {
      return err(appError('INVALID_INPUT', { field: 'sharedBy' }));
    }
    const involved =
      input.paidBy.kind === 'player' ? [...sharedBy, input.paidBy.playerId] : sharedBy;
    const outsider = involved.find((playerId) => !inSession.has(playerId));
    if (outsider !== undefined) {
      return err(appError('PLAYER_NOT_IN_SESSION', { playerId: outsider }));
    }

    const expense: Expense = {
      id: deps.ids.next(),
      sessionId: input.sessionId,
      description: description.value,
      amount: amount.value,
      paidBy: input.paidBy,
      method: input.method,
      photoSha256: input.photoSha256,
      createdAt: tx.now,
      sharedBy,
    };
    await tx.repos.expenses.insert(expense);
    await audit(tx, BANKER, 'expense.create', { type: 'expense', id: expense.id }, null, expense);
    return ok(expense);
  });
}
