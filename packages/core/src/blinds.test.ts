import { describe, expect, it } from 'vitest';
import { generateBlindStructure, MAX_GENERATED_LEVELS } from './blinds';
import { validateLevels } from './clock';

const base = {
  startingSmallBlind: 100,
  levels: 8,
  minutesPerLevel: 15,
  breakEvery: 0,
  breakMinutes: 10,
};

describe('generateBlindStructure', () => {
  it('propone la progresión de docs/03 con inicial 100', () => {
    const structure = generateBlindStructure(base);
    expect(
      structure.map((level) => `${String(level.smallBlind)}/${String(level.bigBlind)}`),
    ).toEqual([
      '100/200',
      '200/400',
      '300/600',
      '400/800',
      '500/1000',
      '600/1200',
      '800/1600',
      '1000/2000',
    ]);
    expect(structure.every((level) => level.minutes === 15 && !level.isBreak)).toBe(true);
  });

  it('intercala descansos cada N niveles, nunca al final (docs/06 #8: cada 6)', () => {
    const structure = generateBlindStructure({ ...base, levels: 12, breakEvery: 6 });
    expect(structure).toHaveLength(13);
    expect(structure[6]).toEqual({
      smallBlind: 0,
      bigBlind: 0,
      ante: 0,
      minutes: 10,
      isBreak: true,
    });
    expect(structure.at(-1)?.isBreak).toBe(false);
    expect(validateLevels(structure).ok).toBe(true);
  });

  it.each([
    ['ciega inicial 0', { startingSmallBlind: 0 }],
    ['niveles 0', { levels: 0 }],
    ['minutos decimales', { minutesPerLevel: 1.5 }],
    ['breakEvery negativo', { breakEvery: -1 }],
    ['descanso de 0 minutos', { breakEvery: 2, breakMinutes: 0 }],
    ['demasiados niveles', { levels: MAX_GENERATED_LEVELS + 1 }],
  ])('lanza con %s', (_label, overrides) => {
    expect(() => generateBlindStructure({ ...base, ...overrides })).toThrow(RangeError);
  });
});
