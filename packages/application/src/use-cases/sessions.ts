import { chipsInPlay, domainError, err, isPlayerBlocked, ok, requireOpen } from '@poker/core';
import { appError } from '../errors';
import type { Player, Purchase, Session, SessionPlayer } from '../model';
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

/** Un jugador del grupo, activo. Los números de una mesa sencilla no se sientan en otra mesa. */
async function requireActivePlayer(tx: Tx, playerId: string): Promise<AppResult<void>> {
  const player = await tx.repos.players.get(playerId);
  if (player?.sessionId !== null) {
    return err(appError('NOT_FOUND', { entity: 'player', id: playerId }));
  }
  if (!player.active) return err(appError('PLAYER_INACTIVE', { playerId }));
  return ok(undefined);
}

function validTable(input: {
  readonly houseFee: number;
  readonly buyIn: Purchase;
  readonly rebuy: Purchase | null;
}): AppResult<number> {
  const fee = nonNegativeInt(input.houseFee, 'houseFee');
  if (!fee.ok) return fee;
  const buyIn = validPurchase(input.buyIn, 'buyIn');
  if (!buyIn.ok) return buyIn;
  if (input.rebuy !== null) {
    const rebuy = validPurchase(input.rebuy, 'rebuy');
    if (!rebuy.ok) return rebuy;
  }
  return fee;
}

const newCashGame = (
  id: string,
  input: { readonly buyIn: Purchase; readonly rebuy: Purchase | null },
  houseFee: number,
  now: number,
  simple: boolean,
): Session => ({
  id,
  type: 'cash_game',
  status: 'open',
  houseFee,
  buyIn: input.buyIn,
  rebuy: input.rebuy,
  addOn: null,
  payoutBps: [],
  createdAt: now,
  settlingAt: null,
  closedAt: null,
  ledgerHash: null,
  simple,
});

/** Crea una mesa libre con sus jugadores (docs/04, H2). */
export function createCashGame(
  deps: Dependencies,
  input: CreateCashGameInput,
): Promise<AppResult<Session>> {
  return inTransaction(deps, async (tx) => {
    const fee = validTable(input);
    if (!fee.ok) return fee;
    if (input.playerIds.length === 0) return err(appError('INVALID_INPUT', { field: 'playerIds' }));
    if (new Set(input.playerIds).size !== input.playerIds.length) {
      return err(appError('PLAYER_ALREADY_IN_SESSION'));
    }
    for (const playerId of input.playerIds) {
      const active = await requireActivePlayer(tx, playerId);
      if (!active.ok) return active;
    }

    const session = newCashGame(deps.ids.next(), input, fee.value, tx.now, false);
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

/** Hasta cuántos jugadores por número admite una mesa sencilla. */
export const MAX_SIMPLE_PLAYERS = 20;

export interface CreateSimpleCashGameInput {
  readonly houseFee: number;
  readonly buyIn: Purchase;
  readonly rebuy: Purchase | null;
  /** Cuántos jugadores hay: se llaman Jugador 1, Jugador 2… */
  readonly playerCount: number;
}

/** El nombre de un jugador por número. */
export const numberedName = (seat: number): string => `Jugador ${String(seat)}`;

/** Crea el jugador por número `seat` de una mesa sencilla y lo sienta. */
async function seatNumberedPlayer(
  deps: Dependencies,
  tx: Tx,
  sessionId: string,
  seat: number,
): Promise<SessionPlayer> {
  const player: Player = {
    id: deps.ids.next(),
    name: numberedName(seat),
    phone: null,
    active: true,
    createdAt: tx.now,
    pin: null,
    failedAttempts: 0,
    lockedUntil: null,
    sessionId,
  };
  await tx.repos.players.insert(player);
  await audit(tx, BANKER, 'player.create', { type: 'player', id: player.id }, null, {
    id: player.id,
    name: player.name,
    sessionId,
  });
  const sessionPlayer = seatPlayer(sessionId, player.id, seat, tx.now);
  await tx.repos.sessionPlayers.insert(sessionPlayer);
  return sessionPlayer;
}

/**
 * Mesa sencilla (docs/03): solo se dice cuántos jugadores hay. Cada uno es un número que existe solo
 * esa noche, y sus movimientos se autorizan al registrarlos, sin foto ni PIN.
 */
export function createSimpleCashGame(
  deps: Dependencies,
  input: CreateSimpleCashGameInput,
): Promise<AppResult<Session>> {
  return inTransaction(deps, async (tx) => {
    const fee = validTable(input);
    if (!fee.ok) return fee;
    if (
      !Number.isSafeInteger(input.playerCount) ||
      input.playerCount < 1 ||
      input.playerCount > MAX_SIMPLE_PLAYERS
    ) {
      return err(appError('INVALID_INPUT', { field: 'playerCount' }));
    }
    const session = newCashGame(deps.ids.next(), input, fee.value, tx.now, true);
    await tx.repos.sessions.insert(session);
    const playerIds: string[] = [];
    for (let seat = 1; seat <= input.playerCount; seat++) {
      playerIds.push((await seatNumberedPlayer(deps, tx, session.id, seat)).playerId);
    }
    await audit(tx, BANKER, 'session.create', { type: 'session', id: session.id }, null, {
      ...session,
      playerIds,
    });
    return ok(session);
  });
}

/** En una mesa sencilla llega uno más: se sienta con el número siguiente. */
export function addNumberedPlayer(
  deps: Dependencies,
  input: { readonly sessionId: string },
): Promise<AppResult<SessionPlayer>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const open = requireOpen(session.value.status);
    if (!open.ok) return open;
    if (!session.value.simple) return err(appError('INVALID_INPUT', { field: 'sessionId' }));
    const seated = await tx.repos.sessionPlayers.listBySession(input.sessionId);
    if (seated.length >= MAX_SIMPLE_PLAYERS) {
      return err(appError('INVALID_INPUT', { field: 'playerCount' }));
    }
    const seat = Math.max(0, ...seated.map((sp) => sp.seat)) + 1;
    const sessionPlayer = await seatNumberedPlayer(deps, tx, input.sessionId, seat);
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
    // En la mesa sencilla solo se sientan números (addNumberedPlayer).
    if (session.value.simple) return err(appError('INVALID_INPUT', { field: 'playerId' }));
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
    // Nadie se va con más fichas de las que hay en juego (docs/03, "Control en la mesa").
    const seats = await tx.repos.sessionPlayers.listBySession(input.sessionId);
    const departed = seats.flatMap((sp) => (sp.leftAt === null ? [] : [sp.finalChips ?? 0]));
    const max = chipsInPlay(transactions, departed);
    if (chips.value > max) return err(appError('CHIPS_EXCEED_IN_PLAY', { max }));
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

/**
 * Corrige una salida mal anotada: el jugador vuelve a la mesa y se anota otra vez (docs/03, "Control en
 * la mesa"). Exige motivo y queda en la auditoría.
 */
export function undoPlayerLeft(
  deps: Dependencies,
  input: { readonly sessionId: string; readonly playerId: string; readonly reason: string },
): Promise<AppResult<SessionPlayer>> {
  return inTransaction(deps, async (tx) => {
    const reason = input.reason.trim();
    if (reason.length === 0) return err(domainError('REASON_REQUIRED'));
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const open = requireOpen(session.value.status);
    if (!open.ok) return open;
    const seated = await loadSessionPlayer(tx, input.sessionId, input.playerId);
    if (!seated.ok) return seated;
    if (seated.value.leftAt === null) {
      return err(appError('PLAYER_NOT_LEFT', { playerId: input.playerId }));
    }
    const updated: SessionPlayer = { ...seated.value, leftAt: null, finalChips: null };
    await tx.repos.sessionPlayers.update(updated);
    await audit(
      tx,
      BANKER,
      'session.player_left_undo',
      { type: 'session', id: input.sessionId },
      seated.value,
      { ...updated, reason },
    );
    return ok(updated);
  });
}
