import { describe, expect, it } from 'vitest';
import type { PinLock } from './model';
import {
  BASE_LOCK_MS,
  checkPin,
  isValidPinFormat,
  lockDurationMs,
  MAX_FREE_ATTEMPTS,
  MAX_LOCK_MS,
} from './pin';
import { FakePinHasher } from './testing';

const hasher = new FakePinHasher();
const NOW = 1_000_000;

async function lockWith(pin: string, failedAttempts = 0, lockedUntil: number | null = null) {
  return { pin: await hasher.hash(pin), failedAttempts, lockedUntil } satisfies PinLock;
}

describe('formato del PIN', () => {
  it.each(['0000', '1234', '9999'])('acepta %s', (pin) => {
    expect(isValidPinFormat(pin)).toBe(true);
  });

  it.each(['', '123', '12345', '12a4', ' 1234', '１２３４'])('rechaza "%s"', (pin) => {
    expect(isValidPinFormat(pin)).toBe(false);
  });
});

describe('espera tras intentos fallidos', () => {
  it('no hay espera antes del quinto fallo', () => {
    for (let attempts = 0; attempts < MAX_FREE_ATTEMPTS; attempts += 1) {
      expect(lockDurationMs(attempts)).toBe(0);
    }
  });

  it('30 s al quinto fallo y se dobla con cada fallo siguiente', () => {
    expect(lockDurationMs(5)).toBe(BASE_LOCK_MS);
    expect(lockDurationMs(6)).toBe(60_000);
    expect(lockDurationMs(7)).toBe(120_000);
    expect(lockDurationMs(8)).toBe(240_000);
  });

  it('nunca pasa de 5 minutos, aunque haya muchísimos fallos', () => {
    expect(lockDurationMs(9)).toBe(MAX_LOCK_MS);
    expect(lockDurationMs(1_000)).toBe(MAX_LOCK_MS);
  });
});

describe('checkPin', () => {
  it('sin PIN configurado pide crearlo', async () => {
    const lock: PinLock = { pin: null, failedAttempts: 0, lockedUntil: null };
    const check = await checkPin(lock, '1234', hasher, NOW);
    expect(check.result).toEqual({ ok: false, error: { code: 'PIN_REQUIRED' } });
    expect(check.lock).toBe(lock);
  });

  it('el PIN correcto limpia los fallos', async () => {
    const check = await checkPin(await lockWith('1234', 3), '1234', hasher, NOW);
    expect(check.result.ok).toBe(true);
    expect(check.lock).toMatchObject({ failedAttempts: 0, lockedUntil: null });
  });

  it('un PIN incorrecto suma un fallo sin bloquear al principio', async () => {
    const check = await checkPin(await lockWith('1234'), '0000', hasher, NOW);
    expect(check.result).toEqual({
      ok: false,
      error: { code: 'PIN_INVALID', details: { failedAttempts: 1, lockedUntil: null } },
    });
    expect(check.lock.failedAttempts).toBe(1);
  });

  it('un PIN con formato inválido cuenta como fallo y no llega al hasher', async () => {
    const check = await checkPin(await lockWith('1234'), 'abcd', hasher, NOW);
    expect(check.lock.failedAttempts).toBe(1);
  });

  it('el quinto fallo bloquea 30 s', async () => {
    const check = await checkPin(await lockWith('1234', 4), '0000', hasher, NOW);
    expect(check.lock).toMatchObject({ failedAttempts: 5, lockedUntil: NOW + BASE_LOCK_MS });
  });

  it('durante el bloqueo ni el PIN correcto entra, y no suma fallos', async () => {
    const lock = await lockWith('1234', 5, NOW + 10);
    const check = await checkPin(lock, '1234', hasher, NOW);
    expect(check.result).toEqual({
      ok: false,
      error: { code: 'PIN_LOCKED', details: { until: NOW + 10 } },
    });
    expect(check.lock).toBe(lock);
  });

  it('cuando vence el bloqueo, el PIN correcto entra', async () => {
    const check = await checkPin(await lockWith('1234', 5, NOW), '1234', hasher, NOW);
    expect(check.result.ok).toBe(true);
  });
});
