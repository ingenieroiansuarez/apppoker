import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from './android-device';

describe('base64', () => {
  it('ida y vuelta con todos los valores de un byte', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('coincide con el base64 estándar', () => {
    expect(bytesToBase64(new TextEncoder().encode('Póker'))).toBe('UMOza2Vy');
    expect([...base64ToBytes('UMOza2Vy')]).toEqual([...new TextEncoder().encode('Póker')]);
  });
});
