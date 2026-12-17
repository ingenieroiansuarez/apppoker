import { createTestDependencies, type TestDependencies } from '@poker/application/testing';
import { openDatabase } from '../open';
import { SqlJsDriver } from '../sql-js-driver';
import type { SqliteUnitOfWork } from '../unit-of-work';

export interface SqliteTestDependencies extends TestDependencies {
  readonly driver: SqlJsDriver;
  /** La misma unidad de trabajo de `uow`, con su tipo de SQLite (respaldo y restauración). */
  readonly sqlite: SqliteUnitOfWork;
}

/** Las mismas dependencias de prueba de `application`, pero sobre SQLite real (sql.js en memoria). */
export async function createSqliteTestDependencies(): Promise<SqliteTestDependencies> {
  const driver = await SqlJsDriver.open();
  const base = createTestDependencies();
  const uow = await openDatabase(driver, base.clock.now());
  return { ...createTestDependencies(uow), driver, sqlite: uow };
}
