import { domainError, type DomainError } from './errors';
import { expectDefined } from './invariant';
import { err, ok, type Result } from './result';

/**
 * Reloj de ciegas (docs/03, "Reglas formales del reloj (v2)").
 *
 * El nivel actual no se guarda: se **deriva** de un ancla (nivel + hora de inicio). Así las ciegas suben
 * solas aunque nadie toque el celular, y no se acumula atraso. Toda acción del banquero re-ancla en el
 * nivel derivado y después aplica el cambio. Las horas son milisegundos; el llamador las provee.
 */

export interface BlindLevel {
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly ante: number;
  readonly minutes: number;
  readonly isBreak: boolean;
}

export type ClockStatus = 'idle' | 'running' | 'paused';

export interface ClockState {
  readonly levels: readonly BlindLevel[];
  readonly status: ClockStatus;
  readonly anchorLevel: number;
  readonly anchorStartedAt: number;
  /** Hora en que se pausó, o null si no está pausado. */
  readonly pausedAt: number | null;
}

export interface ClockView {
  readonly status: ClockStatus;
  readonly levelIndex: number;
  readonly level: BlindLevel;
  readonly nextLevel: BlindLevel | null;
  readonly remainingMs: number;
  /** Venció el último nivel: el reloj se queda ahí en 0. */
  readonly finished: boolean;
}

export type ClockAlarmKind = 'warning' | 'level_up' | 'break_start' | 'break_end' | 'finished';

export interface ClockAlarm {
  readonly at: number;
  readonly kind: ClockAlarmKind;
  /** Nivel al que se entra (o el último, si `finished`). */
  readonly levelIndex: number;
}

const durationMs = (level: BlindLevel): number => level.minutes * 60_000;

const levelAt = (levels: readonly BlindLevel[], index: number): BlindLevel =>
  expectDefined(levels[index], `el nivel ${String(index)}`);

/** Valida una estructura de niveles: al menos un nivel de juego, valores enteros y coherentes. */
export function validateLevels(levels: readonly BlindLevel[]): Result<void, DomainError> {
  if (!levels.some((level) => !level.isBreak)) {
    return err(domainError('INVALID_BLIND_STRUCTURE', { reason: 'no_levels' }));
  }
  for (const [index, level] of levels.entries()) {
    const values = [level.smallBlind, level.bigBlind, level.ante, level.minutes];
    const integers = values.every((value) => Number.isSafeInteger(value) && value >= 0);
    const playable = level.isBreak || (level.smallBlind > 0 && level.bigBlind >= level.smallBlind);
    if (!integers || level.minutes <= 0 || !playable) {
      return err(domainError('INVALID_BLIND_STRUCTURE', { reason: 'invalid_level', index }));
    }
  }
  return ok(undefined);
}

export function createClock(levels: readonly BlindLevel[]): Result<ClockState, DomainError> {
  const valid = validateLevels(levels);
  if (!valid.ok) return valid;
  return ok({ levels, status: 'idle', anchorLevel: 0, anchorStartedAt: 0, pausedAt: null });
}

/** Posición derivada: nivel actual y tiempo transcurrido dentro de él. */
function position(state: ClockState, now: number): { index: number; elapsedMs: number } {
  if (state.status === 'idle') return { index: 0, elapsedMs: 0 };
  const reference = state.pausedAt ?? now;
  let index = state.anchorLevel;
  let elapsedMs = Math.max(0, reference - state.anchorStartedAt);
  const last = state.levels.length - 1;
  while (index < last && elapsedMs >= durationMs(levelAt(state.levels, index))) {
    elapsedMs -= durationMs(levelAt(state.levels, index));
    index += 1;
  }
  return { index, elapsedMs: Math.min(elapsedMs, durationMs(levelAt(state.levels, index))) };
}

export function viewClock(state: ClockState, now: number): ClockView {
  const { index, elapsedMs } = position(state, now);
  const level = levelAt(state.levels, index);
  const remainingMs = durationMs(level) - elapsedMs;
  return {
    status: state.status,
    levelIndex: index,
    level,
    nextLevel: state.levels[index + 1] ?? null,
    remainingMs,
    finished: index === state.levels.length - 1 && remainingMs === 0,
  };
}

/** Fija el reloj en `index` con `elapsedMs` transcurridos, conservando si está pausado. */
function placeAt(state: ClockState, now: number, index: number, elapsedMs: number): ClockState {
  return {
    ...state,
    anchorLevel: index,
    anchorStartedAt: now - elapsedMs,
    pausedAt: state.status === 'paused' ? now : null,
  };
}

export function startClock(state: ClockState, now: number): Result<ClockState, DomainError> {
  if (state.status !== 'idle') return err(domainError('CLOCK_ALREADY_STARTED'));
  return ok({ ...state, status: 'running', anchorLevel: 0, anchorStartedAt: now, pausedAt: null });
}

export function pauseClock(state: ClockState, now: number): Result<ClockState, DomainError> {
  if (state.status !== 'running') return err(domainError('CLOCK_NOT_RUNNING'));
  const { index, elapsedMs } = position(state, now);
  return ok({ ...placeAt(state, now, index, elapsedMs), status: 'paused', pausedAt: now });
}

export function resumeClock(state: ClockState, now: number): Result<ClockState, DomainError> {
  if (state.status !== 'paused') return err(domainError('CLOCK_NOT_PAUSED'));
  const { index, elapsedMs } = position(state, now);
  return ok({ ...placeAt({ ...state, status: 'running' }, now, index, elapsedMs) });
}

function requireStarted(state: ClockState): Result<void, DomainError> {
  return state.status === 'idle' ? err(domainError('CLOCK_NOT_STARTED')) : ok(undefined);
}

/** Pasa al siguiente nivel con su tiempo completo. En el último, lo da por terminado. */
export function skipLevel(state: ClockState, now: number): Result<ClockState, DomainError> {
  const started = requireStarted(state);
  if (!started.ok) return started;
  const { index } = position(state, now);
  const last = state.levels.length - 1;
  return index < last
    ? ok(placeAt(state, now, index + 1, 0))
    : ok(placeAt(state, now, last, durationMs(levelAt(state.levels, last))));
}

/** Vuelve al nivel anterior con su tiempo completo. En el primero, lo reinicia. */
export function previousLevel(state: ClockState, now: number): Result<ClockState, DomainError> {
  const started = requireStarted(state);
  if (!started.ok) return started;
  const { index } = position(state, now);
  return ok(placeAt(state, now, Math.max(0, index - 1), 0));
}

/** Suma (positivo) o resta (negativo) tiempo al restante; queda entre 0 y la duración del nivel. */
export function adjustTime(
  state: ClockState,
  now: number,
  deltaMs: number,
): Result<ClockState, DomainError> {
  const started = requireStarted(state);
  if (!started.ok) return started;
  const { index, elapsedMs } = position(state, now);
  const duration = durationMs(levelAt(state.levels, index));
  const adjusted = Math.min(duration, Math.max(0, elapsedMs - deltaMs));
  return ok(placeAt(state, now, index, adjusted));
}

/**
 * Todas las alarmas futuras mientras el reloj corre: se programan juntas como notificaciones locales,
 * porque con la pantalla apagada la app no puede programar la siguiente (docs/07, DT-010).
 * `warningMs` = aviso previo (0 = sin aviso).
 */
export function upcomingAlarms(state: ClockState, now: number, warningMs: number): ClockAlarm[] {
  if (state.status !== 'running') return [];
  const view = viewClock(state, now);
  if (view.finished) return [];

  const alarms: ClockAlarm[] = [];
  let boundary = now + view.remainingMs;
  for (let index = view.levelIndex; index < state.levels.length; index += 1) {
    const current = levelAt(state.levels, index);
    const next = state.levels[index + 1];
    if (warningMs > 0 && boundary - warningMs > now) {
      const upcoming = next === undefined ? index : index + 1;
      alarms.push({ at: boundary - warningMs, kind: 'warning', levelIndex: upcoming });
    }
    if (next === undefined) {
      alarms.push({ at: boundary, kind: 'finished', levelIndex: index });
      break;
    }
    const kind: ClockAlarmKind = next.isBreak
      ? 'break_start'
      : current.isBreak
        ? 'break_end'
        : 'level_up';
    alarms.push({ at: boundary, kind, levelIndex: index + 1 });
    boundary += durationMs(next);
  }
  return alarms;
}
