import type { Repositories, UnitOfWork } from '@poker/application';
import type { SqlDriver } from './driver';
import { sqliteRepositories } from './repositories';

/**
 * Cada caso de uso en una transacción de SQLite (docs/02, "Integridad"). Las transacciones se
 * serializan: hay una sola conexión y SQLite no permite transacciones anidadas.
 * Si el trabajo termina (aunque sea con un error de negocio) se confirma; si lanza, se deshace.
 */
export class SqliteUnitOfWork implements UnitOfWork {
  private readonly repos: Repositories;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly driver: SqlDriver) {
    this.repos = sqliteRepositories(driver);
  }

  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      await this.driver.begin();
      let result: T;
      try {
        result = await work(this.repos);
      } catch (error) {
        await this.driver.rollback();
        throw error;
      }
      await this.driver.commit();
      return result;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}
