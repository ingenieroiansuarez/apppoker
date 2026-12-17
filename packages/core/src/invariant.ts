/**
 * Devuelve `value` o lanza si es undefined. Para accesos que el algoritmo garantiza (índices dentro de
 * rango, llaves que siempre existen): si lanza, es un error de programación.
 */
export function expectDefined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Invariante rota: falta ${what}`);
  return value;
}
