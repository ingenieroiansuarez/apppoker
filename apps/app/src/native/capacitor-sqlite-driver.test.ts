import { SqlJsDriver } from '@poker/storage-sqlite';
import { describe, expect, it } from 'vitest';
import { runSelfTest } from '../self-test';
import { CapacitorSqliteDriver, type NativeSqlConnection } from './capacitor-sqlite-driver';

/**
 * Imita al plugin nativo sobre sql.js, con sus mañas de Android:
 * - `execute` parte en `;\n` y borra lo que siga a `--` en cada línea (UtilsSQLite.getStatementsArray);
 * - `execute` y `run` abren su propia transacción si no se les pasa `transaction = false`;
 * - `query` devuelve `{ values: [...] }`.
 */
class FakePlugin implements NativeSqlConnection {
  readonly calls: { method: string; transaction: boolean | undefined }[] = [];

  private constructor(private readonly db: SqlJsDriver) {}

  static async open(): Promise<FakePlugin> {
    return new FakePlugin(await SqlJsDriver.open());
  }

  async execute(statements: string, transaction?: boolean): Promise<unknown> {
    this.calls.push({ method: 'execute', transaction });
    const commands = statements
      .split(';\n')
      .map((command) =>
        command
          .split('\n')
          .map((line) => line.split('--')[0]?.trim() ?? '')
          .filter((line) => line !== '')
          .join(' '),
      )
      .filter((command) => command !== '');
    await this.wrap(transaction, async () => {
      for (const command of commands) await this.db.execute(command);
    });
    return { changes: { changes: 0 } };
  }

  async run(statement: string, values: unknown[] = [], transaction?: boolean): Promise<unknown> {
    this.calls.push({ method: 'run', transaction });
    await this.wrap(transaction, () =>
      this.db.run(statement, values as (string | number | null)[]),
    );
    return { changes: { changes: 0 } };
  }

  async query(statement: string, values: unknown[] = []): Promise<{ values?: unknown[] }> {
    return { values: await this.db.query(statement, values as (string | number | null)[]) };
  }

  beginTransaction(): Promise<unknown> {
    return this.db.begin();
  }

  commitTransaction(): Promise<unknown> {
    return this.db.commit();
  }

  rollbackTransaction(): Promise<unknown> {
    return this.db.rollback();
  }

  /** Como el plugin: `transaction` vale `true` si no se pasa. */
  private async wrap(transaction: boolean | undefined, work: () => Promise<void>): Promise<void> {
    if (transaction === false) return work();
    await this.db.begin();
    await work();
    await this.db.commit();
  }
}

describe('CapacitorSqliteDriver', () => {
  it('pasa la suite de contrato y la migración sobre un plugin con sus mañas', async () => {
    const results = await runSelfTest(
      async () => new CapacitorSqliteDriver(await FakePlugin.open()),
    );
    expect(results.filter((result) => !result.ok)).toEqual([]);
    expect(results.length).toBeGreaterThan(10);
  });

  it('siempre le pide al plugin que no abra su propia transacción', async () => {
    const plugin = await FakePlugin.open();
    const driver = new CapacitorSqliteDriver(plugin);
    await driver.execute('CREATE TABLE t (x INTEGER); CREATE TABLE u (y TEXT)');
    await driver.run('INSERT INTO t (x) VALUES (?)', [1]);
    expect(plugin.calls).toEqual([
      { method: 'execute', transaction: false },
      { method: 'execute', transaction: false },
      { method: 'run', transaction: false },
    ]);
  });

  it('el trigger de varias líneas sobrevive: el guion se parte antes de llegar al plugin', async () => {
    const script = `CREATE TABLE t (x INTEGER);
      CREATE TRIGGER t_no_delete BEFORE DELETE ON t
      BEGIN
        SELECT RAISE(ABORT, 'Nada se borra'); -- la regla
      END;`;

    const driver = new CapacitorSqliteDriver(await FakePlugin.open());
    await driver.execute(script);
    await driver.run('INSERT INTO t (x) VALUES (?)', [1]);
    await expect(driver.run('DELETE FROM t WHERE x = ?', [1])).rejects.toThrow('Nada se borra');
  });

  it('se niega a mandar un texto que el plugin dañaría', async () => {
    // El plugin corta el texto en el "--" y la sentencia queda rota.
    await expect((await FakePlugin.open()).execute("SELECT 'a -- b'", false)).rejects.toThrow();

    const driver = new CapacitorSqliteDriver(await FakePlugin.open());
    await expect(driver.execute("SELECT 'a -- b'")).rejects.toThrow('dañaría');
    await expect(driver.execute("SELECT 'línea\nnueva'")).rejects.toThrow('dañaría');
  });

  it('valida las filas que devuelve el plugin', async () => {
    const connection = (values: unknown[] | undefined): NativeSqlConnection => ({
      execute: () => Promise.resolve(undefined),
      run: () => Promise.resolve(undefined),
      query: () => Promise.resolve(values === undefined ? {} : { values }),
      beginTransaction: () => Promise.resolve(undefined),
      commitTransaction: () => Promise.resolve(undefined),
      rollbackTransaction: () => Promise.resolve(undefined),
    });
    await expect(
      new CapacitorSqliteDriver(connection(undefined)).query('SELECT 1'),
    ).resolves.toEqual([]);
    await expect(
      new CapacitorSqliteDriver(connection([{ a: 1, b: 'x', c: null }])).query('SELECT 1'),
    ).resolves.toEqual([{ a: 1, b: 'x', c: null }]);
    await expect(new CapacitorSqliteDriver(connection([[1]])).query('SELECT 1')).rejects.toThrow(
      'Fila inesperada',
    );
    await expect(
      new CapacitorSqliteDriver(connection([{ a: true }])).query('SELECT 1'),
    ).rejects.toThrow('columna a');
  });
});
