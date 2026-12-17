import { describe, expect, it } from 'vitest';
import { assertNonNegativePesos, assertPesos, formatPesos, sumPesos } from './money';

describe('formatPesos', () => {
  it.each([
    [0, '$0'],
    [999, '$999'],
    [1000, '$1.000'],
    [20000, '$20.000'],
    [1250000, '$1.250.000'],
    [123456789, '$123.456.789'],
    [-20000, '-$20.000'],
  ])('%i → %s', (value, expected) => {
    expect(formatPesos(value)).toBe(expected);
  });

  it('rechaza decimales', () => {
    expect(() => formatPesos(10.5)).toThrow(RangeError);
  });
});

describe('assertPesos', () => {
  it('acepta enteros seguros, incluso negativos', () => {
    expect(() => {
      assertPesos(-5);
    }).not.toThrow();
  });

  it.each([0.1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rechaza %s',
    (value) => {
      expect(() => {
        assertPesos(value);
      }).toThrow(/entero de pesos/);
    },
  );

  it('assertNonNegativePesos rechaza negativos y usa la etiqueta', () => {
    expect(() => {
      assertNonNegativePesos(-1, 'cuota');
    }).toThrow(/cuota no puede ser negativo/);
  });
});

describe('sumPesos', () => {
  it('suma enteros', () => {
    expect(sumPesos([100, 200, -50])).toBe(250);
    expect(sumPesos([])).toBe(0);
  });

  it('rechaza un decimal en la lista', () => {
    expect(() => sumPesos([1, 0.5])).toThrow(RangeError);
  });

  it('rechaza una suma que se sale de los enteros seguros', () => {
    expect(() => sumPesos([Number.MAX_SAFE_INTEGER, 1])).toThrow(/suma/);
  });
});
