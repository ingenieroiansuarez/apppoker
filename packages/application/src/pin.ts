import { err, ok, type Result } from '@poker/core';
import { appError, type AppError } from './errors';
import type { PinLock } from './model';
import type { PinHasher } from './ports';

/**
 * Política del PIN (docs/02, "Seguridad"): 4 dígitos; tras 5 intentos fallidos, una espera corta y
 * creciente (30 s, 60 s, 120 s…, máximo 5 min) para no trabar la mesa.
 */
export const PIN_PATTERN = /^\d{4}$/;
export const MAX_FREE_ATTEMPTS = 5;
export const BASE_LOCK_MS = 30_000;
export const MAX_LOCK_MS = 5 * 60_000;

export function isValidPinFormat(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

export function lockDurationMs(failedAttempts: number): number {
  if (failedAttempts < MAX_FREE_ATTEMPTS) return 0;
  const doublings = failedAttempts - MAX_FREE_ATTEMPTS;
  return Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** Math.min(doublings, 10));
}

export interface PinCheck {
  /** Estado del bloqueo que hay que guardar, acierte o no. */
  readonly lock: PinLock;
  readonly result: Result<void, AppError>;
}

/** Verifica un PIN respetando el bloqueo por intentos. */
export async function checkPin(
  lock: PinLock,
  pin: string,
  hasher: PinHasher,
  now: number,
): Promise<PinCheck> {
  if (lock.pin === null) return { lock, result: err(appError('PIN_REQUIRED')) };
  if (lock.lockedUntil !== null && now < lock.lockedUntil) {
    return { lock, result: err(appError('PIN_LOCKED', { until: lock.lockedUntil })) };
  }
  if (isValidPinFormat(pin) && (await hasher.verify(pin, lock.pin))) {
    return { lock: { ...lock, failedAttempts: 0, lockedUntil: null }, result: ok(undefined) };
  }
  const failedAttempts = lock.failedAttempts + 1;
  const duration = lockDurationMs(failedAttempts);
  const lockedUntil = duration > 0 ? now + duration : null;
  return {
    lock: { ...lock, failedAttempts, lockedUntil },
    result: err(appError('PIN_INVALID', { failedAttempts, lockedUntil })),
  };
}
