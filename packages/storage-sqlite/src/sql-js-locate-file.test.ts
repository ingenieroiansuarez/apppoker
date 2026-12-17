import { expect, it } from 'vitest';
import { SqlJsDriver } from './sql-js-driver';

// En su propio archivo: sql.js guarda el módulo tras la primera carga y no vuelve a buscar el .wasm.
it('acepta dónde buscar el .wasm (para el navegador)', async () => {
  const seen: string[] = [];
  const driver = await SqlJsDriver.open({
    locateFile: (file, prefix) => {
      seen.push(file);
      return `${prefix}${file}`;
    },
  });
  expect(await driver.query('SELECT 1 AS uno')).toEqual([{ uno: 1 }]);
  expect(seen).toEqual(['sql-wasm.wasm']);
});
