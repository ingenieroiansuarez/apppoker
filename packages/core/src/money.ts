/**
 * Plata en pesos colombianos enteros (docs/07, DT-003). Nunca decimales ni float.
 *
 * `Pesos` es un alias documental de `number`: cada función pública valida sus montos con
 * `assertPesos`, así un decimal o un número fuera de rango nunca entra al cálculo.
 */
export type Pesos = number;

export type PaymentMethod = 'cash' | 'nequi' | 'daviplata' | 'bank';

/** Orden fijo en que se muestran y calculan las cuentas. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'nequi', 'daviplata', 'bank'];

/** Lanza si `value` no es un entero seguro. Es un error de programación, no de negocio. */
export function assertPesos(value: number, label = 'monto'): asserts value is Pesos {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} debe ser un entero de pesos; se recibió ${String(value)}`);
  }
}

/** Igual que `assertPesos`, pero además exige que no sea negativo. */
export function assertNonNegativePesos(value: number, label = 'monto'): asserts value is Pesos {
  assertPesos(value, label);
  if (value < 0) {
    throw new RangeError(`${label} no puede ser negativo; se recibió ${String(value)}`);
  }
}

export function sumPesos(values: readonly Pesos[]): Pesos {
  let total = 0;
  for (const value of values) {
    assertPesos(value);
    total += value;
  }
  assertPesos(total, 'suma');
  return total;
}

/**
 * Formato colombiano: `$1.250.000`, `-$20.000`, `$0`.
 * No usa `Intl`, para no depender de la configuración regional del celular.
 */
export function formatPesos(value: Pesos): string {
  assertPesos(value);
  const digits = Math.abs(value).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${value < 0 ? '-' : ''}$${grouped}`;
}
