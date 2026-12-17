import type { SqlDriver, SqlRow, SqlValue } from '@poker/storage-sqlite';
import { splitSqlStatements } from '@poker/storage-sqlite';

/**
 * Lo que este adaptador usa de una conexión de `@capacitor-community/sqlite` (`SQLiteDBConnection`).
 * Es una interfaz propia para poder probar el adaptador sin el celular.
 */
export interface NativeSqlConnection {
  execute(statements: string, transaction?: boolean): Promise<unknown>;
  run(statement: string, values?: unknown[], transaction?: boolean): Promise<unknown>;
  query(statement: string, values?: unknown[]): Promise<{ values?: unknown[] }>;
  beginTransaction(): Promise<unknown>;
  commitTransaction(): Promise<unknown>;
  rollbackTransaction(): Promise<unknown>;
}

/**
 * `SqlDriver` sobre el plugin nativo de SQLite. Debe pasar la misma suite de contrato que sql.js.
 *
 * Dos cuidados con el plugin:
 * - Por defecto envuelve cada `execute` y `run` en su propia transacción. Aquí siempre se pasa
 *   `transaction = false`, porque las transacciones las maneja `UnitOfWork` con `begin`/`commit`.
 * - Su `execute` parte el guion con una heurística que rompe los triggers de varias líneas y borra lo
 *   que siga a `--`. Por eso el guion se parte aquí (`splitSqlStatements`) y va una sentencia a la vez.
 */
export class CapacitorSqliteDriver implements SqlDriver {
  constructor(private readonly connection: NativeSqlConnection) {}

  async execute(sql: string): Promise<void> {
    for (const statement of splitSqlStatements(sql)) {
      // Lo que queda con "--" o un salto de línea está dentro de un texto, y el plugin lo dañaría.
      if (statement.includes('--') || statement.includes('\n')) {
        throw new Error(
          `El plugin nativo dañaría esta sentencia ("--" o salto de línea en un texto): ${statement}`,
        );
      }
      await this.connection.execute(statement, false);
    }
  }

  async run(sql: string, params: readonly SqlValue[] = []): Promise<void> {
    await this.connection.run(sql, [...params], false);
  }

  async query(sql: string, params: readonly SqlValue[] = []): Promise<SqlRow[]> {
    const result = await this.connection.query(sql, [...params]);
    return (result.values ?? []).map(toRow);
  }

  async begin(): Promise<void> {
    await this.connection.beginTransaction();
  }

  async commit(): Promise<void> {
    await this.connection.commitTransaction();
  }

  async rollback(): Promise<void> {
    await this.connection.rollbackTransaction();
  }
}

function toRow(raw: unknown): SqlRow {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TypeError(`Fila inesperada del plugin nativo: ${JSON.stringify(raw)}`);
  }
  const row: Record<string, SqlValue> = {};
  for (const [column, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === null || typeof value === 'string' || typeof value === 'number') {
      row[column] = value;
    } else {
      throw new TypeError(`Valor no soportado en la columna ${column}: ${typeof value}`);
    }
  }
  return row;
}
