import type { SqlDriver } from './driver';
import { migrate } from './migrate';
import { SqliteUnitOfWork } from './unit-of-work';

/**
 * Prepara una conexión: llaves foráneas activas (se activan por conexión, fuera de una transacción) y
 * esquema al día. Devuelve la unidad de trabajo que usan los casos de uso.
 */
export async function openDatabase(driver: SqlDriver, now: number): Promise<SqliteUnitOfWork> {
  await driver.execute('PRAGMA foreign_keys = ON');
  await migrate(driver, now);
  return new SqliteUnitOfWork(driver);
}
