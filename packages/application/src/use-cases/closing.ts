import {
  countsTowardPot,
  domainError,
  err,
  finalizeSession as finalizeCore,
  isSha256Hex,
  ledgerHash,
  ok,
  reconcileAccounts,
  settle,
  startSettlement,
  type AccountReconciliation,
  type PaymentMethod,
  type Settlement,
  type SettlementInput,
  type SettlementOutcome,
} from '@poker/core';
import { appError } from '../errors';
import type { Debt, Payout, Session, SessionPlayer } from '../model';
import type { Dependencies } from '../ports';
import {
  audit,
  BANKER,
  inTransaction,
  loadSession,
  notFound,
  type AppResult,
  type Tx,
} from './support';

/**
 * Resultado de la noche que ingresa el banquero: fichas finales (mesa libre) o puestos (torneo), por id
 * de jugador. En mesa libre, los que se fueron antes ya tienen sus fichas guardadas.
 */
export interface OutcomeInput {
  readonly finalChips: Readonly<Record<string, number>>;
  readonly places: Readonly<Record<string, number>>;
}

async function buildSettlementInput(
  tx: Tx,
  session: Session,
  outcome: OutcomeInput,
): Promise<{ input: SettlementInput; seated: SessionPlayer[] }> {
  const seated = await tx.repos.sessionPlayers.listBySession(session.id);
  const transactions = await tx.repos.transactions.listBySession(session.id);
  const expenses = await tx.repos.expenses.listBySession(session.id);

  const settlementOutcome: SettlementOutcome =
    session.type === 'cash_game'
      ? {
          kind: 'cash_game',
          chipsSold: transactions.filter(countsTowardPot).reduce((acc, t) => acc + t.chips, 0),
          finalChips: new Map(
            seated.flatMap((sp): [string, number][] => {
              // Antes del cierre, solo quien se fue tiene fichas guardadas; esas mandan.
              const chips = sp.finalChips ?? outcome.finalChips[sp.playerId];
              return chips === undefined ? [] : [[sp.playerId, chips]];
            }),
          ),
        }
      : {
          kind: 'tournament',
          payoutBps: session.payoutBps,
          places: new Map(Object.entries(outcome.places)),
        };

  return {
    seated,
    input: {
      players: seated.map((sp) => ({ id: sp.playerId, seat: sp.seat })),
      transactions,
      houseFee: session.houseFee,
      expenses: expenses.map((e) => ({
        id: e.id,
        amount: e.amount,
        paidBy: e.paidBy,
        method: e.method,
        sharedBy: e.sharedBy,
      })),
      outcome: settlementOutcome,
    },
  };
}

/** Vista previa del cierre, sin guardar nada (docs/02, paso 3). */
export function previewSettlement(
  deps: Dependencies,
  input: { readonly sessionId: string; readonly outcome: OutcomeInput },
): Promise<AppResult<Settlement>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const { input: settlementInput } = await buildSettlementInput(tx, session.value, input.outcome);
    return settle(settlementInput);
  });
}

/**
 * Confirma la liquidación: cierra la mesa a movimientos, guarda fichas o puestos y crea los pagos,
 * incluido el de la casa (docs/02, pasos 1 y 4).
 */
export function confirmSettlement(
  deps: Dependencies,
  input: { readonly sessionId: string; readonly outcome: OutcomeInput },
): Promise<AppResult<{ settlement: Settlement; payouts: Payout[] }>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadSession(tx, input.sessionId);
    if (!loaded.ok) return loaded;
    const session = loaded.value;
    const transactions = await tx.repos.transactions.listBySession(session.id);
    const transition = startSettlement(session.status, transactions);
    if (!transition.ok) return transition;
    const { input: settlementInput, seated } = await buildSettlementInput(
      tx,
      session,
      input.outcome,
    );
    const settled = settle(settlementInput);
    if (!settled.ok) return settled;
    const settlement = settled.value;

    for (const sp of seated) {
      const finalChips =
        settlementInput.outcome.kind === 'cash_game'
          ? (settlementInput.outcome.finalChips.get(sp.playerId) ?? null)
          : null;
      const place = input.outcome.places[sp.playerId] ?? null;
      await tx.repos.sessionPlayers.update({ ...sp, finalChips, place });
    }

    const payouts: Payout[] = [];
    const newPayout = (to: Payout['to'], amount: number): Payout => ({
      id: deps.ids.next(),
      sessionId: session.id,
      to,
      amount,
      method: null,
      photoSha256: null,
      paidAt: null,
    });
    if (settlement.houseFee > 0) payouts.push(newPayout({ kind: 'house' }, settlement.houseFee));
    for (const player of settlement.players) {
      if (player.net !== 0) {
        payouts.push(newPayout({ kind: 'player', playerId: player.playerId }, player.net));
      }
    }
    for (const payout of payouts) await tx.repos.payouts.insert(payout);

    const updated: Session = { ...session, status: transition.value, settlingAt: tx.now };
    await tx.repos.sessions.update(updated);
    await audit(tx, BANKER, 'session.settle', { type: 'session', id: session.id }, session, {
      session: updated,
      settlement,
      payouts,
    });
    return ok({ settlement, payouts });
  });
}

/** El banquero marca un pago del cierre como hecho (o recibido, si el jugador le pagó). */
export function markPayoutPaid(
  deps: Dependencies,
  input: {
    readonly payoutId: string;
    readonly method: PaymentMethod;
    readonly photoSha256: string | null;
  },
): Promise<AppResult<Payout>> {
  return inTransaction(deps, async (tx) => {
    const payout = await tx.repos.payouts.get(input.payoutId);
    if (payout === null) return notFound('payout', input.payoutId);
    const session = await loadSession(tx, payout.sessionId);
    if (!session.ok) return session;
    if (session.value.status !== 'settling') {
      return err(domainError('SESSION_NOT_SETTLING', { status: session.value.status }));
    }
    if (payout.paidAt !== null) return err(appError('PAYOUT_ALREADY_PAID', { id: payout.id }));
    if (input.photoSha256 !== null && !isSha256Hex(input.photoSha256)) {
      return err(appError('INVALID_INPUT', { field: 'photoSha256' }));
    }
    const updated: Payout = {
      ...payout,
      method: input.method,
      photoSha256: input.photoSha256,
      paidAt: tx.now,
    };
    await tx.repos.payouts.update(updated);
    await audit(tx, BANKER, 'payout.paid', { type: 'payout', id: payout.id }, payout, updated);
    return ok(updated);
  });
}

/**
 * Finaliza la partida (docs/02, paso 6): los pagos a jugadores que no se hicieron pasan a deudas, se
 * calcula la huella y la partida queda cerrada. El pago a la casa debe estar hecho.
 */
export function finalizeSession(
  deps: Dependencies,
  input: { readonly sessionId: string },
): Promise<AppResult<{ session: Session; debts: Debt[] }>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadSession(tx, input.sessionId);
    if (!loaded.ok) return loaded;
    const session = loaded.value;
    const transition = finalizeCore(session.status);
    if (!transition.ok) return transition;
    const payouts = await tx.repos.payouts.listBySession(session.id);
    if (payouts.some((p) => p.to.kind === 'house' && p.paidAt === null)) {
      return err(appError('HOUSE_PAYOUT_PENDING'));
    }

    const debts: Debt[] = payouts.flatMap((payout) =>
      payout.paidAt === null && payout.to.kind === 'player'
        ? [
            {
              id: deps.ids.next(),
              playerId: payout.to.playerId,
              amount: payout.amount,
              originSessionId: session.id,
              createdAt: tx.now,
            },
          ]
        : [],
    );
    for (const debt of debts) await tx.repos.debts.insert(debt);

    const seated = await tx.repos.sessionPlayers.listBySession(session.id);
    const hash = ledgerHash({
      session: { ...session, closedAt: tx.now },
      players: seated.map((sp) => ({
        id: sp.playerId,
        seat: sp.seat,
        finalChips: sp.finalChips,
        place: sp.place,
        leftAt: sp.leftAt,
      })),
      transactions: await tx.repos.transactions.listBySession(session.id),
      expenses: await tx.repos.expenses.listBySession(session.id),
      payouts,
      debts,
    });

    const closed: Session = {
      ...session,
      status: transition.value,
      closedAt: tx.now,
      ledgerHash: hash,
    };
    await tx.repos.sessions.update(closed);
    await audit(tx, BANKER, 'session.finalize', { type: 'session', id: session.id }, session, {
      session: closed,
      debts,
    });
    return ok({ session: closed, debts });
  });
}

/** Cuadre por cuenta de la noche (docs/03, regla 8 v2). */
export function accountsForSession(
  deps: Dependencies,
  input: { readonly sessionId: string },
): Promise<AppResult<AccountReconciliation>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    return ok(
      reconcileAccounts({
        transactions: await tx.repos.transactions.listBySession(input.sessionId),
        payouts: await tx.repos.payouts.listBySession(input.sessionId),
        expenses: await tx.repos.expenses.listBySession(input.sessionId),
        previousDebtPayments: await tx.repos.debtPayments.listBySession(input.sessionId),
      }),
    );
  });
}
