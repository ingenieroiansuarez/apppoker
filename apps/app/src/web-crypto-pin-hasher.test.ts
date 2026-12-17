import { Pbkdf2PinHasher } from '@poker/application';
import { describe, expect, it } from 'vitest';
import { WebCryptoPinHasher } from './web-crypto-pin-hasher';

const subtle = globalThis.crypto.subtle;
const fixedSalt = (length: number) => new Uint8Array(length).fill(1);

describe('WebCryptoPinHasher', () => {
  it('da el mismo vector que Pbkdf2PinHasher (PIN 1234, sal 0x01…, 1000 iteraciones)', async () => {
    const hash = await new WebCryptoPinHasher(subtle, fixedSalt, 1000).hash('1234');
    expect(hash).toEqual({
      algorithm: 'pbkdf2-sha256',
      iterations: 1000,
      saltHex: '01'.repeat(16),
      hashHex: '8b39bc74dae21973e681a272cedb9951bc533ff81a22990a4bd627fed4cc791a',
    });
    expect(hash).toEqual(await new Pbkdf2PinHasher(fixedSalt, 1000).hash('1234'));
  });

  it('verifica los PIN guardados por el otro adaptador, y al revés', async () => {
    const random = (length: number) => globalThis.crypto.getRandomValues(new Uint8Array(length));
    const web = new WebCryptoPinHasher(subtle, random, 1000);
    const noble = new Pbkdf2PinHasher(random, 1000);

    expect(await web.verify('4321', await noble.hash('4321'))).toBe(true);
    expect(await noble.verify('4321', await web.hash('4321'))).toBe(true);
    expect(await web.verify('0000', await noble.hash('4321'))).toBe(false);
  });

  it('usa 100.000 iteraciones por defecto y rechaza un hash de otro largo', async () => {
    const stored = await new WebCryptoPinHasher(subtle, fixedSalt).hash('1234');
    expect(stored.iterations).toBe(100_000);
    const web = new WebCryptoPinHasher(subtle, fixedSalt, 1000);
    expect(await web.verify('1234', { ...stored, iterations: 1000, hashHex: 'ab' })).toBe(false);
  });
});
