import { initialSchema } from './001-initial';
import { simpleTable } from './002-simple-table';
import { blindClock } from './003-blind-clock';

export interface Migration {
  /** Números consecutivos desde 1. Nunca se cambia una migración ya publicada: se agrega otra. */
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'esquema inicial', sql: initialSchema },
  { version: 2, name: 'mesa sencilla', sql: simpleTable },
  { version: 3, name: 'reloj de ciegas', sql: blindClock },
];
