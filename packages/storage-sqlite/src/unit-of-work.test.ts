import { err, ok } from '@poker/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@poker/application';
import { createSqliteTestDependencies } from './testing';

describe('SqliteUnitOfWork', () => {
  it('confirma lo escrito aunque el resultado sea un error de negocio', async () => {
    const { uow } = await createSqliteTestDependencies();
    const result = await uow.run(async (repos) => {
      await repos.settings.save({ ...DEFAULT_SETTINGS, houseName: 'Donde Pacho' });
      return err({ code: 'PIN_INVALID' });
    });
    expect(result.ok).toBe(false);
    expect((await uow.run((repos) => repos.settings.get())).houseName).toBe('Donde Pacho');
  });

  it('deshace todo si el trabajo lanza', async () => {
    const { uow } = await createSqliteTestDependencies();
    await expect(
      uow.run(async (repos) => {
        await repos.settings.save({ ...DEFAULT_SETTINGS, houseName: 'Donde Pacho' });
        throw new Error('falla a mitad');
      }),
    ).rejects.toThrow('falla a mitad');
    expect(await uow.run((repos) => repos.settings.get())).toEqual(DEFAULT_SETTINGS);
  });

  it('un error de SQLite (por ejemplo, un trigger) deshace la transacción', async () => {
    const { uow, driver } = await createSqliteTestDependencies();
    await expect(
      uow.run(async (repos) => {
        await repos.settings.save(DEFAULT_SETTINGS);
        await driver.run('DELETE FROM settings');
      }),
    ).rejects.toThrow('Nada se borra');
    expect(await driver.query('SELECT count(*) AS n FROM settings')).toEqual([{ n: 0 }]);
  });

  it('las transacciones corren una tras otra y siguen tras un fallo', async () => {
    const { uow } = await createSqliteTestDependencies();
    const order: string[] = [];
    const first = uow.run(async () => {
      order.push('1:inicio');
      await Promise.resolve();
      order.push('1:fin');
      throw new Error('x');
    });
    const second = uow.run(() => {
      order.push('2');
      return Promise.resolve(ok(2));
    });
    await expect(first).rejects.toThrow('x');
    expect(await second).toEqual(ok(2));
    expect(order).toEqual(['1:inicio', '1:fin', '2']);
  });
});
