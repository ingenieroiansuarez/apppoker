import { describe, expect, it } from 'vitest';
import { groupThousands, parseWholeNumber } from './ui';

describe('números en los campos', () => {
  it('deja solo los dígitos de lo que se escribe', () => {
    expect(parseWholeNumber('100.000')).toBe(100_000);
    expect(parseWholeNumber('$ 1.250.000')).toBe(1_250_000);
    expect(parseWholeNumber('007')).toBe(7);
    expect(parseWholeNumber('0')).toBe(0);
  });

  it('vacío o sin dígitos es null; también lo que no cabe en un entero seguro', () => {
    expect(parseWholeNumber('')).toBeNull();
    expect(parseWholeNumber('abc')).toBeNull();
    expect(parseWholeNumber('99999999999999999999')).toBeNull();
  });

  it('agrupa con puntos de miles', () => {
    expect(groupThousands(100_000)).toBe('100.000');
    expect(groupThousands(10)).toBe('10');
  });
});
