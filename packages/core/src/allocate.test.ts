import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allocateLargestRemainder, splitEvenly } from './allocate';

describe('allocateLargestRemainder', () => {
  it('caso 1 de docs/03: 500.000 por fichas 0/25.000/20.000/15.000', () => {
    expect(allocateLargestRemainder(500_000, [0, 25_000, 20_000, 15_000])).toEqual([
      0, 208_333, 166_667, 125_000,
    ]);
  });

  it('el peso sobrante va a la fracción mayor', () => {
    // 10 con pesos 2 y 1: 10×2/3 = 6,67 y 10×1/3 = 3,33 → 7 y 3
    expect(allocateLargestRemainder(10, [2, 1])).toEqual([7, 3]);
  });

  it('en empate de fracciones gana la parte que aparece antes', () => {
    expect(allocateLargestRemainder(100_000, [1, 1, 1])).toEqual([33_334, 33_333, 33_333]);
    expect(allocateLargestRemainder(2, [1, 1, 1])).toEqual([1, 1, 0]);
  });

  it('no pierde precisión con productos mayores que MAX_SAFE_INTEGER', () => {
    const total = 9_000_000_000_000; // 9 × 10^12
    const result = allocateLargestRemainder(total, [3_000_000_000, 6_000_000_000]);
    expect(result).toEqual([3_000_000_000_000, 6_000_000_000_000]);
  });

  it('total 0 da todo 0', () => {
    expect(allocateLargestRemainder(0, [1, 2])).toEqual([0, 0]);
  });

  it.each([
    ['sin partes', 10, []],
    ['peso negativo', 10, [1, -1]],
    ['peso decimal', 10, [1.5]],
    ['suma de pesos 0', 10, [0, 0]],
  ])('lanza con %s', (_label, total, weights) => {
    expect(() => allocateLargestRemainder(total, weights)).toThrow(RangeError);
  });

  it('lanza con total negativo o decimal', () => {
    expect(() => allocateLargestRemainder(-1, [1])).toThrow(RangeError);
    expect(() => allocateLargestRemainder(1.5, [1])).toThrow(RangeError);
  });

  it('propiedad: la suma es exacta y cada parte difiere del ideal en menos de 1 peso', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000_000 }),
        fc.array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 1, maxLength: 12 }),
        (total, weights) => {
          fc.pre(weights.some((weight) => weight > 0));
          const result = allocateLargestRemainder(total, weights);
          const weightSum = weights.reduce((acc, weight) => acc + weight, 0);
          expect(result.reduce((acc, value) => acc + value, 0)).toBe(total);
          result.forEach((value, index) => {
            const ideal = (total * weights[index]!) / weightSum;
            expect(Math.abs(value - ideal)).toBeLessThan(1 + 1e-6);
            expect(Number.isSafeInteger(value)).toBe(true);
          });
        },
      ),
    );
  });
});

describe('splitEvenly', () => {
  it('caso 3 de docs/03: 100.000 entre 3', () => {
    expect(splitEvenly(100_000, 3)).toEqual([33_334, 33_333, 33_333]);
  });

  it('lanza con 0 partes', () => {
    expect(() => splitEvenly(100, 0)).toThrow(RangeError);
  });
});
