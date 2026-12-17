import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import type { PinHash } from '../model';
import type { PinHasher } from '../ports';

/** Fuente de bytes aleatorios; en la app, `crypto.getRandomValues`. */
export type RandomBytes = (length: number) => Uint8Array;

export const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

/**
 * PIN con PBKDF2-SHA256 y sal por persona. Con 10.000 PIN posibles, esto no resiste un ataque con la base
 * en la mano; evita que el PIN quede en claro. El control real es la visibilidad (docs/07, DT-010).
 */
export class Pbkdf2PinHasher implements PinHasher {
  constructor(
    private readonly randomBytes: RandomBytes,
    private readonly iterations = PBKDF2_ITERATIONS,
  ) {}

  async hash(pin: string): Promise<PinHash> {
    const salt = this.randomBytes(SALT_BYTES);
    const key = await derive(pin, salt, this.iterations);
    return {
      algorithm: 'pbkdf2-sha256',
      iterations: this.iterations,
      saltHex: bytesToHex(salt),
      hashHex: bytesToHex(key),
    };
  }

  async verify(pin: string, stored: PinHash): Promise<boolean> {
    const key = await derive(pin, hexToBytes(stored.saltHex), stored.iterations);
    return constantTimeEqual(bytesToHex(key), stored.hashHex);
  }
}

function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  return pbkdf2Async(sha256, utf8ToBytes(pin), salt, { c: iterations, dkLen: KEY_BYTES });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}
