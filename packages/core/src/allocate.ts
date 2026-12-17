import { assertNonNegativePesos, type Pesos } from './money';

/**
 * Reparte `total` pesos en partes proporcionales a `weights` con el método del residuo mayor
 * (docs/03, regla 6):
 *
 * 1. Cada parte recibe `floor(total × peso / suma de pesos)`.
 * 2. Los pesos que sobran van, de a uno, a las partes con mayor fracción.
 * 3. Si dos fracciones empatan, gana la que aparece antes en `weights`. Quien llama decide ese orden
 *    (orden de asiento, o mejor puesto en torneos).
 *
 * Los productos intermedios se calculan con BigInt para no perder precisión. La suma del resultado es
 * siempre exactamente `total`.
 *
 * Lanza si los datos son inválidos (pesos negativos, suma de pesos 0): quien llama debe validar antes
 * y devolver un error de negocio.
 */
export function allocateLargestRemainder(total: Pesos, weights: readonly number[]): Pesos[] {
  assertNonNegativePesos(total, 'total a repartir');
  if (weights.length === 0) {
    throw new RangeError('No hay partes entre las cuales repartir');
  }
  for (const weight of weights) {
    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new RangeError(`Peso inválido: ${String(weight)}`);
    }
  }
  const weightSum = weights.reduce((acc, weight) => acc + BigInt(weight), 0n);
  if (weightSum === 0n) {
    throw new RangeError('La suma de los pesos es 0');
  }

  const bigTotal = BigInt(total);
  const shares = weights.map((weight, index) => {
    const numerator = bigTotal * BigInt(weight);
    return { index, floor: numerator / weightSum, remainder: numerator % weightSum };
  });

  const assigned = shares.reduce((acc, share) => acc + share.floor, 0n);
  let leftover = Number(bigTotal - assigned);

  const byLargestRemainder = [...shares].sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return a.remainder > b.remainder ? -1 : 1;
    }
    return a.index - b.index;
  });

  const result = shares.map((share) => share.floor);
  for (const share of byLargestRemainder) {
    if (leftover === 0) {
      break;
    }
    result[share.index] = share.floor + 1n;
    leftover -= 1;
  }
  return result.map((value) => Number(value));
}

/** Reparte `total` en `parts` partes iguales; los pesos sobrantes van a las primeras. */
export function splitEvenly(total: Pesos, parts: number): Pesos[] {
  if (!Number.isSafeInteger(parts) || parts <= 0) {
    throw new RangeError(`Número de partes inválido: ${String(parts)}`);
  }
  return allocateLargestRemainder(
    total,
    Array.from({ length: parts }, () => 1),
  );
}
