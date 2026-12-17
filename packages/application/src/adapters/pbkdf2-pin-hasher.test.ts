import { describe, expect, it } from 'vitest';
import { PBKDF2_ITERATIONS, Pbkdf2PinHasher, type RandomBytes } from './pbkdf2-pin-hasher';

/** Bytes "aleatorios" predecibles: cada llamada usa un valor distinto. */
function countingBytes(): RandomBytes {
  let call = 0;
  return (length) => {
    call += 1;
    return new Uint8Array(length).fill(call);
  };
}

describe('Pbkdf2PinHasher', () => {
  const fast = () => new Pbkdf2PinHasher(countingBytes(), 1_000);

  it('por defecto usa 100.000 iteraciones', async () => {
    const stored = await new Pbkdf2PinHasher(countingBytes()).hash('1234');
    expect(stored.iterations).toBe(PBKDF2_ITERATIONS);
    expect(PBKDF2_ITERATIONS).toBe(100_000);
  });

  it('guarda algoritmo, sal de 16 bytes y clave de 32 bytes, nunca el PIN', async () => {
    const stored = await fast().hash('1234');
    expect(stored).toMatchObject({ algorithm: 'pbkdf2-sha256', iterations: 1_000 });
    expect(stored.saltHex).toBe('01'.repeat(16));
    expect(stored.hashHex).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain('1234');
  });

  it('coincide con un vector calculado aparte (PBKDF2-HMAC-SHA256)', async () => {
    // python3 -c "import hashlib;print(hashlib.pbkdf2_hmac('sha256',b'1234',bytes([1]*16),1000).hex())"
    const stored = await fast().hash('1234');
    expect(stored.hashHex).toBe('8b39bc74dae21973e681a272cedb9951bc533ff81a22990a4bd627fed4cc791a');
  });

  it('verifica el PIN correcto y rechaza los demás', async () => {
    const hasher = fast();
    const stored = await hasher.hash('1234');
    expect(await hasher.verify('1234', stored)).toBe(true);
    expect(await hasher.verify('1235', stored)).toBe(false);
    expect(await hasher.verify('', stored)).toBe(false);
  });

  it('la misma clave con otra sal da otro hash', async () => {
    const hasher = fast();
    const first = await hasher.hash('1234');
    const second = await hasher.hash('1234');
    expect(first.saltHex).not.toBe(second.saltHex);
    expect(first.hashHex).not.toBe(second.hashHex);
  });

  it('usa las iteraciones guardadas, no las del hasher actual', async () => {
    const stored = await fast().hash('1234');
    const stronger = new Pbkdf2PinHasher(countingBytes(), 5_000);
    expect(await stronger.verify('1234', stored)).toBe(true);
  });

  it('un hash guardado de otro largo no coincide', async () => {
    const stored = await fast().hash('1234');
    expect(await fast().verify('1234', { ...stored, hashHex: stored.hashHex.slice(2) })).toBe(
      false,
    );
  });
});
