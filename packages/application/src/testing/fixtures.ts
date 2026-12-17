import { expect } from 'vitest';
import type { Result, TransactionKind } from '@poker/core';
import type { AppError } from '../errors';
import type { Player, Session, SessionTransaction } from '../model';
import type { Dependencies } from '../ports';
import { createPlayer } from '../use-cases/players';
import { createCashGame } from '../use-cases/sessions';
import {
  authorizeTransaction,
  confirmTransactionWithPin,
  registerTransaction,
} from '../use-cases/transactions';
import { photoNumber, unwrap } from './scenario';

/** Cada `register` de prueba lleva una foto distinta (una foto es de un solo movimiento). */
let testPhotos = 1000;

/** Comprueba que el resultado es un error con ese código y lo devuelve. */
export function expectErr<T>(result: Result<T, AppError>, code: AppError['code']): AppError {
  expect(result).toMatchObject({ ok: false, error: { code } });
  if (result.ok) throw new Error('inalcanzable');
  return result.error;
}

/** PIN de prueba del jugador en la posición `index` (0 → 1111, 1 → 2222…). */
export const pinFor = (index: number): string => String(index + 1).repeat(4);

export async function seedPlayers(deps: Dependencies, names: readonly string[]): Promise<Player[]> {
  const players: Player[] = [];
  for (const [index, name] of names.entries()) {
    players.push(unwrap(await createPlayer(deps, { name, phone: null, pin: pinFor(index) })));
  }
  return players;
}

/** Mesa libre de $100.000 por entrada y recarga, 10.000 fichas cada una, cuota de $100.000. */
export async function openCashGame(
  deps: Dependencies,
  players: readonly Player[],
  options: { readonly rebuy?: boolean } = {},
): Promise<Session> {
  return unwrap(
    await createCashGame(deps, {
      houseFee: 100_000,
      buyIn: { amount: 100_000, chips: 10_000 },
      rebuy: options.rebuy === false ? null : { amount: 100_000, chips: 10_000 },
      playerIds: players.map((p) => p.id),
    }),
  );
}

export async function register(
  deps: Dependencies,
  session: Session,
  player: Player,
  kind: TransactionKind = 'buy_in',
  photoSha256: string | null = photoNumber((testPhotos += 1)),
): Promise<SessionTransaction> {
  return unwrap(
    await registerTransaction(deps, {
      sessionId: session.id,
      playerId: player.id,
      kind,
      method: 'nequi',
      photoSha256,
    }),
  );
}

/** Registra, confirma con el PIN y autoriza: el camino feliz de un movimiento. */
export async function buyAuthorized(
  deps: Dependencies,
  session: Session,
  player: Player,
  pin: string,
  kind: TransactionKind = 'buy_in',
): Promise<SessionTransaction> {
  const registered = await register(deps, session, player, kind);
  unwrap(await confirmTransactionWithPin(deps, { transactionId: registered.id, pin }));
  return unwrap(await authorizeTransaction(deps, { transactionId: registered.id }));
}
