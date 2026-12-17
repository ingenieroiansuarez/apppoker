import { describe, expect, it } from 'vitest';
import { SqlJsDriver } from './sql-js-driver';
import { DRIVER_CONTRACT } from './testing';

describe('SqlJsDriver cumple el contrato de SqlDriver', () => {
  it.each(DRIVER_CONTRACT.map((check) => [check.name, check] as const))(
    '%s',
    async (_name, check) => {
      const driver = await SqlJsDriver.open();
      try {
        await check.run(driver);
      } finally {
        driver.close();
      }
    },
  );
});

describe('SqlJsDriver', () => {
  it('exporta el archivo completo y se puede reabrir desde él (respaldo)', async () => {
    const original = await SqlJsDriver.open();
    await original.execute("CREATE TABLE t (s TEXT); INSERT INTO t VALUES ('respaldo');");
    const restored = await SqlJsDriver.open({ bytes: original.export() });
    expect(await restored.query('SELECT s FROM t')).toEqual([{ s: 'respaldo' }]);
  });

  it('las columnas binarias no se soportan', async () => {
    const driver = await SqlJsDriver.open();
    await expect(driver.query("SELECT x'00' AS b")).rejects.toThrow(
      'Columna binaria no soportada: b',
    );
  });

  it('un error que no es Error se convierte en Error', async () => {
    const driver = await SqlJsDriver.open();
    driver.close();
    await expect(driver.execute('SELECT 1')).rejects.toBeInstanceOf(Error);
  });
});
