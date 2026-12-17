import type { Result, Settlement } from '@poker/core';
import type { AppError } from '../errors';
import type { Debt, Payout, Player, Session } from '../model';
import type { Dependencies } from '../ports';
import { confirmSettlement, finalizeSession, markPayoutPaid } from '../use-cases/closing';
import { recordExpense } from '../use-cases/expenses';
import { createPlayer } from '../use-cases/players';
import { createCashGame } from '../use-cases/sessions';
import {
  authorizeTransaction,
  confirmTransactionWithPin,
  registerTransaction,
} from '../use-cases/transactions';

export const PHOTO = 'c'.repeat(64);

/** Una foto de prueba distinta por número: cada movimiento lleva su propio comprobante (docs/03). */
export const photoNumber = (n: number): string => n.toString(16).padStart(64, 'a');

export function unwrap<T>(result: Result<T, AppError>): T {
  if (!result.ok) throw new Error(`Se esperaba éxito: ${JSON.stringify(result.error)}`);
  return result.value;
}

export interface Case1Night {
  readonly players: Record<'A' | 'B' | 'C' | 'D', Player>;
  readonly session: Session;
  readonly settlement: Settlement;
  readonly payouts: Payout[];
  readonly closed: Session;
  readonly debts: Debt[];
}

/**
 * La noche del caso de prueba 1 (docs/03) de punta a punta, solo con casos de uso. Corre igual sobre
 * repositorios en memoria y sobre SQLite: así se prueba que ambos cumplen el mismo contrato.
 * `leaveUnpaid` deja sin pagar el pago a ese jugador, para probar las deudas.
 */
export async function playCase1Night(
  deps: Dependencies,
  options: { readonly leaveUnpaid?: 'B' } = {},
): Promise<Case1Night> {
  const names = ['A', 'B', 'C', 'D'] as const;
  const players = {} as Record<(typeof names)[number], Player>;
  for (const [index, name] of names.entries()) {
    const pin = String(index + 1).repeat(4);
    players[name] = unwrap(await createPlayer(deps, { name, phone: null, pin }));
  }
  const pinOf = (name: (typeof names)[number]) => String(names.indexOf(name) + 1).repeat(4);

  const session = unwrap(
    await createCashGame(deps, {
      houseFee: 100_000,
      buyIn: { amount: 100_000, chips: 10_000 },
      rebuy: { amount: 100_000, chips: 10_000 },
      playerIds: names.map((name) => players[name].id),
    }),
  );

  let photos = 0;
  const buy = async (name: (typeof names)[number], kind: 'buy_in' | 'rebuy') => {
    const registered = unwrap(
      await registerTransaction(deps, {
        sessionId: session.id,
        playerId: players[name].id,
        kind,
        method: 'nequi',
        photoSha256: photoNumber((photos += 1)),
      }),
    );
    unwrap(
      await confirmTransactionWithPin(deps, { transactionId: registered.id, pin: pinOf(name) }),
    );
    unwrap(await authorizeTransaction(deps, { transactionId: registered.id }));
  };
  for (const name of names) await buy(name, 'buy_in');
  await buy('A', 'rebuy');
  await buy('D', 'rebuy');

  unwrap(
    await recordExpense(deps, {
      sessionId: session.id,
      description: 'Trago',
      amount: 80_000,
      paidBy: { kind: 'player', playerId: players.C.id },
      method: 'cash',
      photoSha256: null,
      sharedBy: null,
    }),
  );

  const finalChips = { A: 0, B: 25_000, C: 20_000, D: 15_000 };
  const { settlement, payouts } = unwrap(
    await confirmSettlement(deps, {
      sessionId: session.id,
      outcome: {
        finalChips: Object.fromEntries(names.map((name) => [players[name].id, finalChips[name]])),
        places: {},
      },
    }),
  );

  for (const payout of payouts) {
    const unpaid =
      options.leaveUnpaid !== undefined &&
      payout.to.kind === 'player' &&
      payout.to.playerId === players[options.leaveUnpaid].id;
    if (!unpaid) {
      unwrap(
        await markPayoutPaid(deps, { payoutId: payout.id, method: 'nequi', photoSha256: null }),
      );
    }
  }

  const { session: closed, debts } = unwrap(await finalizeSession(deps, { sessionId: session.id }));
  return { players, session, settlement, payouts, closed, debts };
}
