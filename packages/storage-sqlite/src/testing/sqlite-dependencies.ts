import { createTestDependencies, type TestDependencies } from '@poker/application/testing';
import { openDatabase } from '../open';
import { SqlJsDriver } from '../sql-js-driver';

export interface SqliteTestDependencies extends TestDependencies {
  readonly driver: SqlJsDriver;
}

/** Las mismas dependencias de prueba de `application`, pero sobre SQLite real (sql.js en memoria). */
export async function createSqliteTestDependencies(): Promise<SqliteTestDependencies> {
  const driver = await SqlJsDriver.open();
  const base = createTestDependencies();
  const uow = await openDatabase(driver, base.clock.now());
  return { ...createTestDependencies(uow), driver };
}
