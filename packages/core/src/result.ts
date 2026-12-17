/**
 * Resultado de una operación que puede fallar por una regla de negocio (docs/07, DT-004).
 * Los errores de programación no usan Result: se lanzan como excepción.
 */
export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
