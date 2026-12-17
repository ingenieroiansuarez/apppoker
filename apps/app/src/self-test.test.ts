import { SqlJsDriver, type SqlDriver } from '@poker/storage-sqlite';
import { DRIVER_CONTRACT } from '@poker/storage-sqlite/driver-contract';
import { describe, expect, it } from 'vitest';
import { runSelfTest } from './self-test';

describe('autodiagnóstico', () => {
  it('con sql.js pasan el contrato y la migración', async () => {
    const results = await runSelfTest(() => SqlJsDriver.open());
    expect(results).toHaveLength(DRIVER_CONTRACT.length + 1);
    expect(results.filter((r) => !r.ok)).toEqual([]);
  });

  it('un driver que falla deja el chequeo en rojo con el motivo, sin detener los demás', async () => {
    const broken = async (): Promise<SqlDriver> => {
      const driver = await SqlJsDriver.open();
      return {
        execute: driver.execute.bind(driver),
        run: driver.run.bind(driver),
        begin: driver.begin.bind(driver),
        commit: driver.commit.bind(driver),
        rollback: driver.rollback.bind(driver),
        // Devuelve siempre vacío: rompe los chequeos que leen filas.
        query: () => Promise.resolve([]),
      };
    };
    const results = await runSelfTest(broken);
    expect(results).toHaveLength(DRIVER_CONTRACT.length + 1);
    const failed = results.filter((r) => !r.ok);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed[0]?.detail).toContain('se esperaba');
  });
});
