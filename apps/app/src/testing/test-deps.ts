import type { Dependencies } from '@poker/application';
import { SqlJsDriver } from '@poker/storage-sqlite';
import { createPhotos, type Photos } from '../photos';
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

/**
 * Fotos de prueba: cada `capture` entrega una "foto" distinta (o `null` si la siguiente respuesta es
 * cancelar) y se guardan en memoria.
 */
export function testPhotos(answers: ('photo' | 'cancel' | Error)[] = []): Photos & {
  readonly taken: () => number;
} {
  const saved = new Map<string, Uint8Array>();
  let count = 0;
  const photos = createPhotos(
    {
      pick: () => {
        const answer = answers.shift() ?? 'photo';
        if (answer instanceof Error) return Promise.reject(answer);
        if (answer === 'cancel') return Promise.resolve(null);
        count += 1;
        return Promise.resolve(new TextEncoder().encode(`foto ${String(count)}`));
      },
    },
    {
      write: (path, bytes) => {
        saved.set(path, bytes);
        return Promise.resolve();
      },
      read: (path) => Promise.resolve(saved.get(path) ?? null),
    },
    (bytes) => Promise.resolve(bytes),
  );
  return { ...photos, taken: () => count };
}
