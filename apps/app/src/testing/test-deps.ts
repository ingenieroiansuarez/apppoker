import type { Dependencies } from '@poker/application';
import { SqlJsDriver } from '@poker/storage-sqlite';
import { createDependencies } from '../services';

/** Dependencias reales sobre sql.js en memoria, con una hora fija que avanza un segundo por lectura. */
export async function testDeps(start = Date.UTC(2026, 11, 17, 23)): Promise<Dependencies> {
  let now = start;
  return createDependencies(await SqlJsDriver.open(), {
    now: () => (now += 1000),
    randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
    subtle: crypto.subtle,
  });
}
