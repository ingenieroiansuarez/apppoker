import initSqlJs, { type Database, type SqlValue as SqlJsValue } from 'sql.js';
import type { SqlDriver, SqlRow, SqlValue } from './driver';

/**
 * `SqlDriver` sobre sql.js (SQLite compilado a WebAssembly). Se usa en las pruebas y en la versión web
 * de desarrollo. En Node encuentra solo su archivo `.wasm`; en el navegador hay que pasar `locateFile`.
 */
export class SqlJsDriver implements SqlDriver {
  private constructor(private readonly db: Database) {}

  static async open(
    options: {
      readonly bytes?: Uint8Array;
      /** Dónde está el `.wasm`; `prefix` es la carpeta donde sql.js lo buscaría por defecto. */
      readonly locateFile?: (file: string, prefix: string) => string;
    } = {},
  ): Promise<SqlJsDriver> {
    const SQL = await initSqlJs(
      options.locateFile === undefined ? {} : { locateFile: options.locateFile },
    );
    return new SqlJsDriver(new SQL.Database(options.bytes ?? null));
  }

  execute(sql: string): Promise<void> {
    return this.attempt(() => {
      this.db.exec(sql);
    });
  }

  run(sql: string, params: readonly SqlValue[] = []): Promise<void> {
    return this.attempt(() => {
      this.db.run(sql, [...params]);
    });
  }

  query(sql: string, params: readonly SqlValue[] = []): Promise<SqlRow[]> {
    return this.attempt(() => {
      const statement = this.db.prepare(sql, [...params]);
      try {
        const rows: SqlRow[] = [];
        while (statement.step()) rows.push(toRow(statement.getAsObject()));
        return rows;
      } finally {
        statement.free();
      }
    });
  }

  begin(): Promise<void> {
    return this.execute('BEGIN IMMEDIATE');
  }

  commit(): Promise<void> {
    return this.execute('COMMIT');
  }

  rollback(): Promise<void> {
    return this.execute('ROLLBACK');
  }

  /** El archivo completo de la base: es el respaldo (docs/02, "Integridad"). */
  export(): Uint8Array {
    return this.db.export();
  }

  close(): void {
    this.db.close();
  }

  /** sql.js lanza de forma síncrona; aquí se convierte en una promesa rechazada. */
  private attempt<T>(work: () => T): Promise<T> {
    try {
      return Promise.resolve(work());
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

function toRow(raw: Record<string, SqlJsValue>): SqlRow {
  const row: Record<string, SqlValue> = {};
  for (const [column, value] of Object.entries(raw)) {
    if (value instanceof Uint8Array) throw new TypeError(`Columna binaria no soportada: ${column}`);
    row[column] = value;
  }
  return row;
}
