/**
 * JSON canónico (docs/07, DT-006): sin espacios, claves ordenadas por código UTF-16, arreglos en el
 * orden dado, solo enteros seguros. Lanza con cualquier valor que no se pueda representar de forma
 * única (decimales, NaN, undefined, funciones, fechas sin convertir…).
 */
export type CanonicalValue =
  | string
  | number
  | boolean
  | null
  | readonly CanonicalValue[]
  | { readonly [key: string]: CanonicalValue };

export function canonicalize(value: CanonicalValue): string {
  return serialize(value, '$');
}

function serialize(value: unknown, path: string): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new TypeError(`${path}: solo se permiten enteros seguros; se recibió ${String(value)}`);
    }
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item, index) => serialize(item, `${path}[${String(index)}]`)).join(',')}]`;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const body = keys.map(
      (key) => `${JSON.stringify(key)}:${serialize(record[key], `${path}.${key}`)}`,
    );
    return `{${body.join(',')}}`;
  }
  throw new TypeError(`${path}: tipo no permitido en JSON canónico (${typeof value})`);
}
