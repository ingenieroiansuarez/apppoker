import { bytesToHex } from '@noble/hashes/utils.js';
import type { Clock, IdGenerator } from '../ports';
import type { RandomBytes } from './pbkdf2-pin-hasher';

/**
 * UUIDv7 (RFC 9562): 48 bits de milisegundos + versión 7 + variante + 74 bits aleatorios.
 * Ordenable por fecha y estable al migrar a la nube (docs/07, DT-006).
 */
export class UuidV7Generator implements IdGenerator {
  constructor(
    private readonly clock: Clock,
    private readonly randomBytes: RandomBytes,
  ) {}

  next(): string {
    const ms = this.clock.now();
    if (!Number.isSafeInteger(ms) || ms < 0 || ms >= 2 ** 48) {
      throw new RangeError(`Hora inválida para UUIDv7: ${String(ms)}`);
    }
    const bytes = new Uint8Array(16);
    let time = BigInt(ms);
    for (let index = 5; index >= 0; index -= 1) {
      bytes[index] = Number(time & 0xffn);
      time >>= 8n;
    }
    bytes.set(this.randomBytes(10), 6);
    const view = new DataView(bytes.buffer);
    view.setUint8(6, 0x70 | (view.getUint8(6) & 0x0f)); // versión 7
    view.setUint8(8, 0x80 | (view.getUint8(8) & 0x3f)); // variante RFC 9562
    const hex = bytesToHex(bytes);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
}

export const UUID_V7_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
