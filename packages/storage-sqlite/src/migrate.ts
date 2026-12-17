import type { SqlDriver } from './driver';
import { MIGRATIONS, type Migration } from './migrations';
import { int } from './row';

const CREATE_MIGRATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY CHECK (typeof(version) = 'integer' AND version > 0),
  name       TEXT    NOT NULL,
  applied_at INTEGER NOT NULL CHECK (typeof(applied_at) = 'integer')
);`;

export async function schemaVersion(driver: SqlDriver): Promise<number> {
  await driver.execute(CREATE_MIGRATIONS_TABLE);
  const rows = await driver.query('SELECT version FROM schema_migrations');
  return rows.reduce((max, row) => Math.max(max, int(row, 'version')), 0);
}

/**
 * Aplica las migraciones pendientes, cada una en su transacción: si una falla, la base queda en la
 * versión anterior completa. Devuelve la versión final.
 */
export async function migrate(
  driver: SqlDriver,
  now: number,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<number> {
  assertConsecutive(migrations);
  let version = await schemaVersion(driver);
  const latest = migrations.at(-1)?.version ?? 0;
  if (version > latest) {
    throw new Error(
      `La base es de una versión más nueva de la app (esquema ${version}, esta app conoce hasta ${latest}).`,
    );
  }
  for (const migration of migrations.filter((m) => m.version > version)) {
    await driver.begin();
    try {
      await driver.execute(migration.sql);
      await driver.run(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [migration.version, migration.name, now],
      );
      await driver.commit();
    } catch (error) {
      await driver.rollback();
      throw error;
    }
    version = migration.version;
  }
  return version;
}

function assertConsecutive(migrations: readonly Migration[]): void {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(
        `Migraciones fuera de orden: se esperaba la ${index + 1} y llegó la ${migration.version}.`,
      );
    }
  });
}
