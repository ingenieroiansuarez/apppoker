import {
  adjustTime,
  createClock,
  err,
  ok,
  pauseClock,
  previousLevel,
  requireOpen,
  resumeClock,
  skipLevel,
  startClock,
  type BlindLevel,
  type ClockState,
  type DomainError,
  type Result,
} from '@poker/core';
import { appError } from '../errors';
import type { SessionClock } from '../model';
import type { Dependencies } from '../ports';
import { audit, BANKER, inTransaction, loadSession, type AppResult, type Tx } from './support';

/** Aviso previo máximo: 10 minutos. Más que eso ya no es un aviso. */
export const MAX_WARNING_SECONDS = 600;

/** El reloj de la partida, o null si no se ha configurado. */
export function getClock(deps: Dependencies, sessionId: string): Promise<SessionClock | null> {
  return deps.uow.run((repos) => repos.clocks.get(sessionId));
}

async function openSession(tx: Tx, sessionId: string): Promise<AppResult<void>> {
  const session = await loadSession(tx, sessionId);
  if (!session.ok) return session;
  return requireOpen(session.value.status);
}

const toState = (clock: SessionClock): ClockState => ({
  levels: clock.levels,
  status: clock.status,
  anchorLevel: clock.anchorLevel,
  anchorStartedAt: clock.anchorStartedAt,
  pausedAt: clock.pausedAt,
});

export interface ConfigureClockInput {
  readonly sessionId: string;
  readonly levels: readonly BlindLevel[];
  readonly warningSeconds: number;
}

/**
 * Pone (o cambia) la estructura de ciegas y el aviso previo. El reloj queda sin arrancar: si ya
 * corría, se reinicia desde el primer nivel (queda en la auditoría cómo estaba).
 */
export function configureClock(
  deps: Dependencies,
  input: ConfigureClockInput,
): Promise<AppResult<SessionClock>> {
  return inTransaction(deps, async (tx) => {
    const open = await openSession(tx, input.sessionId);
    if (!open.ok) return open;
    const { warningSeconds } = input;
    if (
      !Number.isSafeInteger(warningSeconds) ||
      warningSeconds < 0 ||
      warningSeconds > MAX_WARNING_SECONDS
    ) {
      return err(appError('INVALID_INPUT', { field: 'warningSeconds' }));
    }
    const state = createClock(input.levels.map((level) => ({ ...level })));
    if (!state.ok) return state;

    const before = await tx.repos.clocks.get(input.sessionId);
    const after: SessionClock = {
      sessionId: input.sessionId,
      ...state.value,
      warningSeconds,
      updatedAt: tx.now,
    };
    await tx.repos.clocks.save(after);
    await audit(
      tx,
      BANKER,
      'clock.configure',
      { type: 'session', id: input.sessionId },
      before,
      after,
    );
    return ok(after);
  });
}

export type ClockAction =
  | { readonly kind: 'start' | 'pause' | 'resume' | 'skip' | 'previous' }
  /** Suma (positivo) o resta (negativo) tiempo al nivel actual. */
  | { readonly kind: 'adjust'; readonly deltaMs: number };

function apply(
  state: ClockState,
  now: number,
  action: ClockAction,
): Result<ClockState, DomainError> {
  switch (action.kind) {
    case 'start':
      return startClock(state, now);
    case 'pause':
      return pauseClock(state, now);
    case 'resume':
      return resumeClock(state, now);
    case 'skip':
      return skipLevel(state, now);
    case 'previous':
      return previousLevel(state, now);
    case 'adjust':
      return adjustTime(state, now, action.deltaMs);
  }
}

/** Arranca, pausa, reanuda, salta, vuelve o ajusta el reloj (docs/03). Cada acción queda auditada. */
export function runClock(
  deps: Dependencies,
  input: { readonly sessionId: string; readonly action: ClockAction },
): Promise<AppResult<SessionClock>> {
  return inTransaction(deps, async (tx) => {
    const open = await openSession(tx, input.sessionId);
    if (!open.ok) return open;
    const { action } = input;
    if (action.kind === 'adjust' && !Number.isSafeInteger(action.deltaMs)) {
      return err(appError('INVALID_INPUT', { field: 'deltaMs' }));
    }
    const before = await tx.repos.clocks.get(input.sessionId);
    if (before === null)
      return err(appError('NOT_FOUND', { entity: 'clock', id: input.sessionId }));

    const next = apply(toState(before), tx.now, action);
    if (!next.ok) return next;
    const after: SessionClock = { ...before, ...next.value, updatedAt: tx.now };
    await tx.repos.clocks.save(after);
    await audit(
      tx,
      BANKER,
      `clock.${action.kind}`,
      { type: 'session', id: input.sessionId },
      before,
      after,
    );
    return ok(after);
  });
}
