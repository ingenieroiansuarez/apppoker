import type { SqlDriver } from '@poker/storage-sqlite';
import { MIGRATIONS, migrate } from '@poker/storage-sqlite';
import { DRIVER_CONTRACT } from '@poker/storage-sqlite/driver-contract';

export interface CheckResult {
  readonly name: string;
  readonly ok: boolean;
  /** Mensaje del error, si falló. */
  readonly detail: string | null;
}

/** Abre una base vacía y nueva para cada chequeo. */
export type OpenDriver = () => Promise<SqlDriver>;

const migrationCheck = {
  name: `las migraciones llegan a la versión ${MIGRATIONS.length}`,
  run: async (driver: SqlDriver): Promise<void> => {
    await driver.execute('PRAGMA foreign_keys = ON');
    const version = await migrate(driver, Date.now());
    if (version !== MIGRATIONS.length) throw new Error(`quedó en la versión ${version}`);
  },
};

/**
 * Autodiagnóstico: la suite de contrato de `SqlDriver` y la migración, sobre el SQLite que haya. En la
 * web es sql.js; en el celular (H1) será el plugin de Capacitor, con estos mismos chequeos.
 */
export async function runSelfTest(open: OpenDriver): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of [...DRIVER_CONTRACT, migrationCheck]) {
    try {
      await check.run(await open());
      results.push({ name: check.name, ok: true, detail: null });
    } catch (error) {
      results.push({
        name: check.name,
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}
