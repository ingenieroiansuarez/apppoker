import type { SqlRow, SqlValue } from './driver';

/**
 * Lectura estricta de columnas. Un tipo inesperado es un dato dañado (error de programación): se lanza
 * para que la transacción se deshaga, en vez de seguir con datos raros.
 */
function column(row: SqlRow, name: string): SqlValue {
  if (!(name in row)) throw new Error(`Falta la columna ${name}`);
  return row[name] ?? null;
}

export function text(row: SqlRow, name: string): string {
  const value = column(row, name);
  if (typeof value !== 'string') throw new TypeError(`${name} debía ser texto`);
  return value;
}

export function textOrNull(row: SqlRow, name: string): string | null {
  return column(row, name) === null ? null : text(row, name);
}

export function int(row: SqlRow, name: string): number {
  const value = column(row, name);
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError(`${name} debía ser entero`);
  }
  return value;
}

export function intOrNull(row: SqlRow, name: string): number | null {
  return column(row, name) === null ? null : int(row, name);
}

export function bool(row: SqlRow, name: string): boolean {
  return int(row, name) === 1;
}

/** Valor de un conjunto cerrado (estado, tipo, medio de pago…). */
export function oneOf<T extends string>(row: SqlRow, name: string, allowed: readonly T[]): T {
  const value = text(row, name);
  if (!(allowed as readonly string[]).includes(value)) {
    throw new TypeError(`${name} tiene un valor desconocido: ${value}`);
  }
  return value as T;
}

export function json(row: SqlRow, name: string): unknown {
  return JSON.parse(text(row, name)) as unknown;
}
