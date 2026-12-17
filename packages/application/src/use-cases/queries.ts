import { countsTowardPot, isPlayerBlocked, ok, type Pesos } from '@poker/core';
import type { Player, Session, SessionPlayer, SessionTransaction } from '../model';
import type { Dependencies } from '../ports';
import { notFound, type AppResult } from './support';

/**
 * Consultas de solo lectura para las pantallas. No escriben ni dejan rastro en `audit_log`: solo leen,
 * dentro de una transacción para ver un estado consistente.
 */

export interface SessionSummary {
  readonly session: Session;
  readonly playerCount: number;
  /** Lo que entró por movimientos autorizados. */
  readonly pot: Pesos;
}

/** Todas las partidas, de la más reciente a la más vieja. */
export function listSessions(deps: Dependencies): Promise<SessionSummary[]> {
  return deps.uow.run(async (repos) => {
    const sessions = await repos.sessions.list();
    const summaries: SessionSummary[] = [];
    for (const session of sessions) {
      const players = await repos.sessionPlayers.listBySession(session.id);
      const transactions = await repos.transactions.listBySession(session.id);
      summaries.push({ session, playerCount: players.length, pot: potOf(transactions) });
    }
    return summaries.sort((a, b) => b.session.createdAt - a.session.createdAt);
  });
}

export interface SessionPlayerView {
  readonly player: Player;
  readonly seat: SessionPlayer;
  /** Pesos que puso, solo movimientos autorizados. */
  readonly paidIn: Pesos;
  /** Fichas que compró, solo movimientos autorizados. */
  readonly chipsBought: number;
  /** Tiene movimientos sin resolver: no puede seguir jugando (docs/01, "Regla de bloqueo"). */
  readonly blocked: boolean;
}

export interface SessionView {
  readonly session: Session;
  /** En orden de asiento. */
  readonly players: readonly SessionPlayerView[];
  /** En orden de creación. */
  readonly transactions: readonly SessionTransaction[];
  readonly pot: Pesos;
}

/** Todo lo que muestra la pantalla de una partida. */
export function getSessionView(
  deps: Dependencies,
  sessionId: string,
): Promise<AppResult<SessionView>> {
  return deps.uow.run(async (repos) => {
    const session = await repos.sessions.get(sessionId);
    if (session === null) return notFound('session', sessionId);
    const seats = await repos.sessionPlayers.listBySession(sessionId);
    const transactions = await repos.transactions.listBySession(sessionId);

    const players: SessionPlayerView[] = [];
    for (const seat of seats) {
      const player = await repos.players.get(seat.playerId);
      // La llave foránea garantiza que existe: si no, es un error de programación.
      if (player === null) throw new Error(`Jugador ${seat.playerId} sentado pero inexistente`);
      const own = transactions.filter((tx) => tx.playerId === seat.playerId && countsTowardPot(tx));
      players.push({
        player,
        seat,
        paidIn: own.reduce((sum, tx) => sum + tx.amount, 0),
        chipsBought: own.reduce((sum, tx) => sum + tx.chips, 0),
        blocked: isPlayerBlocked(seat.playerId, transactions),
      });
    }
    return ok({ session, players, transactions, pot: potOf(transactions) });
  });
}

function potOf(transactions: readonly SessionTransaction[]): Pesos {
  return transactions.filter(countsTowardPot).reduce((sum, tx) => sum + tx.amount, 0);
}
