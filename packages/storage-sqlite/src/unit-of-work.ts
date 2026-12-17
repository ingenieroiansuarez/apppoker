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
    return this.exclusive(() => work(this.repos));
  }

  /**
   * Trabajo directo sobre la conexión, en la misma fila que los casos de uso y en una transacción. Lo
   * usan el respaldo y la restauración, que leen y escriben todas las tablas de una vez.
   */
  exclusive<T>(work: (driver: SqlDriver) => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      await this.driver.begin();
      let result: T;
      try {
        result = await work(this.driver);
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
