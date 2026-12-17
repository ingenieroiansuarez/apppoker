import { describe, expect, it } from 'vitest';
import { expectDefined } from './invariant';

describe('expectDefined', () => {
  it('devuelve el valor, incluso falsy', () => {
    expect(expectDefined(0, 'x')).toBe(0);
    expect(expectDefined(null, 'x')).toBeNull();
  });

  it('lanza con undefined', () => {
    expect(() => {
      expectDefined(undefined, 'el nivel 3');
    }).toThrow('Invariante rota: falta el nivel 3');
  });
});
