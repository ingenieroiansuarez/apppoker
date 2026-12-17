import type { BlindLevel } from './clock';

/**
 * Progresión típica de ciegas pequeñas, como múltiplo de la inicial (docs/03, "Propuesta automática").
 * Con inicial 100: 100, 200, 300, 400, 500, 600, 800, 1.000, …
 */
const PROGRESSION = [
  1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400,
  500,
] as const;

export const MAX_GENERATED_LEVELS = PROGRESSION.length;

export interface BlindGeneratorOptions {
  readonly startingSmallBlind: number;
  readonly levels: number;
  readonly minutesPerLevel: number;
  /** Cada cuántos niveles de juego se intercala un descanso; 0 = sin descansos. */
  readonly breakEvery: number;
  readonly breakMinutes: number;
}

/** Propone una estructura de ciegas que el banquero puede editar. Lanza si las opciones son inválidas. */
export function generateBlindStructure(options: BlindGeneratorOptions): BlindLevel[] {
  const { startingSmallBlind, levels, minutesPerLevel, breakEvery, breakMinutes } = options;
  const positive = [startingSmallBlind, levels, minutesPerLevel];
  if (!positive.every((value) => Number.isSafeInteger(value) && value > 0)) {
    throw new RangeError('Ciega inicial, niveles y minutos deben ser enteros positivos');
  }
  if (!Number.isSafeInteger(breakEvery) || breakEvery < 0) {
    throw new RangeError('breakEvery debe ser un entero ≥ 0');
  }
  if (breakEvery > 0 && (!Number.isSafeInteger(breakMinutes) || breakMinutes <= 0)) {
    throw new RangeError('Los descansos deben durar al menos un minuto');
  }
  if (levels > MAX_GENERATED_LEVELS) {
    throw new RangeError(`Máximo ${String(MAX_GENERATED_LEVELS)} niveles`);
  }

  const structure: BlindLevel[] = [];
  PROGRESSION.slice(0, levels).forEach((multiplier, index) => {
    const smallBlind = startingSmallBlind * multiplier;
    structure.push({
      smallBlind,
      bigBlind: smallBlind * 2,
      ante: 0,
      minutes: minutesPerLevel,
      isBreak: false,
    });
    const played = index + 1;
    if (breakEvery > 0 && played % breakEvery === 0 && played < levels) {
      structure.push({ smallBlind: 0, bigBlind: 0, ante: 0, minutes: breakMinutes, isBreak: true });
    }
  });
  return structure;
}
