import { domainError, err, isPlayerBlocked, ok, requireOpen } from '@poker/core';
import { appError } from '../errors';
import type { Purchase, Session, SessionPlayer } from '../model';
import type { Dependencies } from '../ports';
import {
  audit,
  BANKER,
  inTransaction,
  loadSession,
  nonNegativeInt,
  positivePesos,
  type AppResult,
  type Tx,
} from './support';

export interface CreateCashGameInput {
  readonly houseFee: number;
  readonly buyIn: Purchase;
  /** Recarga; null si en esta mesa no se permite recargar. */
  readonly rebuy: Purchase | null;
  /** Jugadores de la noche, en orden de asiento. */
  readonly playerIds: readonly string[];
}

function validPurchase(purchase: Purchase, field: string): AppResult<Purchase> {
  const amount = positivePesos(purchase.amount, `${field}.amount`);
  if (!amount.ok) return amount;
  const chips = positivePesos(purchase.chips, `${field}.chips`);
  if (!chips.ok) return chips;
  return ok(purchase);
}

async function requireActivePlayer(tx: Tx, playerId: string): Promise<AppResult<void>> {
  const player = await tx.repos.players.get(playerId);
  if (player === null) return err(appError('NOT_FOUND', { entity: 'player', id: playerId }));
  if (!player.active) return err(appError('PLAYER_INACTIVE', { playerId }));
  return ok(undefined);
}

/** Crea una mesa libre con sus jugadores (docs/04, H2). */
export function createCashGame(
  deps: Dependencies,
  input: CreateCashGameInput,
): Promise<AppResult<Session>> {
  return inTransaction(deps, async (tx) => {
    const fee = nonNegativeInt(input.houseFee, 'houseFee');
    if (!fee.ok) return fee;
    const buyIn = validPurchase(input.buyIn, 'buyIn');
    if (!buyIn.ok) return buyIn;
    if (input.rebuy !== null) {
      const rebuy = validPurchase(input.rebuy, 'rebuy');
      if (!rebuy.ok) return rebuy;
    }
    if (input.playerIds.length === 0) return err(appError('INVALID_INPUT', { field: 'playerIds' }));
    if (new Set(input.playerIds).size !== input.playerIds.length) {
      return err(appError('PLAYER_ALREADY_IN_SESSION'));
    }
    for (const playerId of input.playerIds) {
      const active = await requireActivePlayer(tx, playerId);
      if (!active.ok) return active;
    }

    const session: Session = {
      id: deps.ids.next(),
      type: 'cash_game',
      status: 'open',
      houseFee: fee.value,
      buyIn: input.buyIn,
      rebuy: input.rebuy,
      addOn: null,
      payoutBps: [],
      createdAt: tx.now,
      settlingAt: null,
      closedAt: null,
      ledgerHash: null,
    };
    await tx.repos.sessions.insert(session);
    for (const [index, playerId] of input.playerIds.entries()) {
      await tx.repos.sessionPlayers.insert(seatPlayer(session.id, playerId, index + 1, tx.now));
    }
    await audit(tx, BANKER, 'session.create', { type: 'session', id: session.id }, null, {
      ...session,
      playerIds: input.playerIds,
    });
    return ok(session);
  });
}

const seatPlayer = (
  sessionId: string,
  playerId: string,
  seat: number,
  joinedAt: number,
): SessionPlayer => ({
  sessionId,
  playerId,
  seat,
  joinedAt,
  leftAt: null,
  finalChips: null,
  place: null,
});

/** Un jugador llega tarde: se sienta al final (último orden de asiento). */
export function addPlayerToSession(
  deps: Dependencies,
  input: { readonly sessionId: string; readonly playerId: string },
): Promise<AppResult<SessionPlayer>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const open = requireOpen(session.value.status);
    if (!open.ok) return open;
    const active = await requireActivePlayer(tx, input.playerId);
    if (!active.ok) return active;
    const seated = await tx.repos.sessionPlayers.listBySession(input.sessionId);
    if (seated.some((sp) => sp.playerId === input.playerId)) {
      return err(appError('PLAYER_ALREADY_IN_SESSION', { playerId: input.playerId }));
    }
    const seat = Math.max(0, ...seated.map((sp) => sp.seat)) + 1;
    const sessionPlayer = seatPlayer(input.sessionId, input.playerId, seat, tx.now);
    await tx.repos.sessionPlayers.insert(sessionPlayer);
    await audit(
      tx,
      BANKER,
      'session.player_join',
      { type: 'session', id: input.sessionId },
      null,
      sessionPlayer,
    );
    return ok(sessionPlayer);
  });
}

/** Busca al jugador en la partida. */
export async function loadSessionPlayer(
  tx: Tx,
  sessionId: string,
  playerId: string,
): Promise<AppResult<SessionPlayer>> {
  const seated = await tx.repos.sessionPlayers.listBySession(sessionId);
  const found = seated.find((sp) => sp.playerId === playerId);
  return found === undefined
    ? err(appError('PLAYER_NOT_IN_SESSION', { sessionId, playerId }))
    : ok(found);
}

/**
 * Un jugador se va antes del cierre: se anotan sus fichas y se le paga al cierre (docs/06 #4).
 * No puede irse con movimientos sin resolver.
 */
export function recordPlayerLeft(
  deps: Dependencies,
  input: { readonly sessionId: string; readonly playerId: string; readonly finalChips: number },
): Promise<AppResult<SessionPlayer>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const open = requireOpen(session.value.status);
    if (!open.ok) return open;
    const chips = nonNegativeInt(input.finalChips, 'finalChips');
    if (!chips.ok) return chips;
    const seated = await loadSessionPlayer(tx, input.sessionId, input.playerId);
    if (!seated.ok) return seated;
    if (seated.value.leftAt !== null) {
      return err(appError('PLAYER_LEFT_SESSION', { playerId: input.playerId }));
    }
    const transactions = await tx.repos.transactions.listBySession(input.sessionId);
    if (isPlayerBlocked(input.playerId, transactions)) {
      return err(domainError('SESSION_HAS_PENDING_TRANSACTIONS', { playerId: input.playerId }));
    }
    const updated: SessionPlayer = { ...seated.value, leftAt: tx.now, finalChips: chips.value };
    await tx.repos.sessionPlayers.update(updated);
    await audit(
      tx,
      BANKER,
      'session.player_left',
      { type: 'session', id: input.sessionId },
      seated.value,
      updated,
    );
    return ok(updated);
  });
}
