/**
 * Lo mínimo que este paquete necesita de SQLite. Lo implementan `SqlJsDriver` (pruebas y web) y, desde
 * H1, el adaptador de `@capacitor-community/sqlite` en el celular. La suite de contrato
 * (`testing/driver-contract.ts`) comprueba que ambos se comportan igual (docs/02, "Riesgos").
 *
 * Es asíncrono porque el plugin del celular lo es. Una sola conexión; quien llama serializa el acceso.
 */
export type SqlValue = string | number | null;
export type SqlRow = Readonly<Record<string, SqlValue>>;

export interface SqlDriver {
  /** Corre uno o varios comandos sin parámetros (migraciones, PRAGMA). */
  execute(sql: string): Promise<void>;
  /** Corre un comando con parámetros posicionales (`?`). */
  run(sql: string, params?: readonly SqlValue[]): Promise<void>;
  /** Corre una consulta y devuelve las filas como objetos por nombre de columna. */
  query(sql: string, params?: readonly SqlValue[]): Promise<SqlRow[]>;
  begin(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}
