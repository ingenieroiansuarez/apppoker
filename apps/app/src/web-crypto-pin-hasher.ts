import { PBKDF2_ITERATIONS, type PinHash, type PinHasher } from '@poker/application';

const SALT_BYTES = 16;
const KEY_BITS = 256;

/**
 * El mismo PBKDF2-SHA256 de `Pbkdf2PinHasher` (mismos parámetros, mismo resultado), pero con WebCrypto,
 * que en el celular es unas 7 veces más rápido que JavaScript puro. Así el jugador no espera al
 * confirmar con su PIN. Los PIN guardados con uno se verifican con el otro.
 */
export class WebCryptoPinHasher implements PinHasher {
  constructor(
    private readonly subtle: SubtleCrypto,
    private readonly randomBytes: (length: number) => Uint8Array,
    private readonly iterations = PBKDF2_ITERATIONS,
  ) {}

  async hash(pin: string): Promise<PinHash> {
    const salt = this.randomBytes(SALT_BYTES);
    return {
      algorithm: 'pbkdf2-sha256',
      iterations: this.iterations,
      saltHex: toHex(salt),
      hashHex: toHex(await this.derive(pin, salt, this.iterations)),
    };
  }

  async verify(pin: string, stored: PinHash): Promise<boolean> {
    const key = toHex(await this.derive(pin, fromHex(stored.saltHex), stored.iterations));
    // Comparación en tiempo constante.
    if (key.length !== stored.hashHex.length) return false;
    let diff = 0;
    for (let i = 0; i < key.length; i += 1)
      diff |= key.charCodeAt(i) ^ stored.hashHex.charCodeAt(i);
    return diff === 0;
  }

  private async derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
    const material = await this.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await this.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations },
      material,
      KEY_BITS,
    );
    return new Uint8Array(bits);
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1)
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}
