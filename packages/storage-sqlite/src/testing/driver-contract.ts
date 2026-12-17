import type { SqlDriver } from '../driver';

/**
 * Contrato de `SqlDriver`: lo que este paquete da por hecho de SQLite. No depende de Vitest para poder
 * correrlo también en el celular, desde la pantalla de autodiagnóstico (docs/04, H1).
 * Cada chequeo recibe una base vacía y lanza si algo no se cumple.
 */
export interface DriverCheck {
  readonly name: string;
  readonly run: (driver: SqlDriver) => Promise<void>;
}

function assertEqual(actual: unknown, expected: unknown, what: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: se esperaba ${e} y llegó ${a}`);
}

async function assertRejects(
  promise: Promise<unknown>,
  what: string,
  message?: string,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (message !== undefined && !text.includes(message)) {
      throw new Error(`${what}: el error debía decir "${message}" y dijo "${text}"`, {
        cause: error,
      });
    }
    return;
  }
  throw new Error(`${what}: debía fallar`);
}

const TABLE = 'CREATE TABLE t (id INTEGER PRIMARY KEY, n INTEGER, s TEXT)';

export const DRIVER_CONTRACT: readonly DriverCheck[] = [
  {
    name: 'corre varios comandos en un solo execute',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(`${TABLE}; INSERT INTO t (id) VALUES (1); INSERT INTO t (id) VALUES (2);`);
      assertEqual(await db.query('SELECT id FROM t ORDER BY id'), [{ id: 1 }, { id: 2 }], 'filas');
    },
  },
  {
    name: 'parámetros y filas con nombre de columna',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      await db.run('INSERT INTO t (id, n, s) VALUES (?, ?, ?)', [1, 42, 'hola']);
      assertEqual(
        await db.query('SELECT n, s FROM t WHERE id = ?', [1]),
        [{ n: 42, s: 'hola' }],
        'fila',
      );
      assertEqual(await db.query('SELECT n FROM t WHERE id = ?', [2]), [], 'sin filas');
    },
  },
  {
    name: 'enteros grandes (fechas en ms y montos) vuelven como number exacto',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      for (const [id, n] of [
        [1, 1_765_000_000_000],
        [2, Number.MAX_SAFE_INTEGER],
        [3, -250_000],
      ] as const) {
        await db.run('INSERT INTO t (id, n) VALUES (?, ?)', [id, n]);
        const [row] = await db.query('SELECT n, typeof(n) AS type FROM t WHERE id = ?', [id]);
        assertEqual(row, { n, type: 'integer' }, `entero ${n}`);
      }
    },
  },
  {
    name: 'null y texto con tildes, eñes y emoji',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      const s = 'Ñandú pagó $1.250.000 🂡';
      await db.run('INSERT INTO t (id, n, s) VALUES (?, ?, ?)', [1, null, s]);
      assertEqual(await db.query('SELECT n, s FROM t'), [{ n: null, s }], 'fila');
    },
  },
  {
    name: 'commit guarda y rollback descarta',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      await db.begin();
      await db.run('INSERT INTO t (id) VALUES (1)');
      await db.commit();
      await db.begin();
      await db.run('INSERT INTO t (id) VALUES (2)');
      await db.rollback();
      assertEqual(await db.query('SELECT id FROM t'), [{ id: 1 }], 'filas');
    },
  },
  {
    name: 'una violación de restricción rechaza la promesa',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      await db.run('INSERT INTO t (id) VALUES (1)');
      await assertRejects(db.run('INSERT INTO t (id) VALUES (1)'), 'llave repetida');
      await assertRejects(db.query('SELECT * FROM no_existe'), 'tabla inexistente');
    },
  },
  {
    name: 'RAISE(ABORT) de un trigger rechaza con su mensaje',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(`${TABLE};
        CREATE TRIGGER t_no_delete BEFORE DELETE ON t BEGIN SELECT RAISE(ABORT, 'Nada se borra'); END;`);
      await db.run('INSERT INTO t (id) VALUES (1)');
      await assertRejects(db.run('DELETE FROM t'), 'borrar', 'Nada se borra');
      assertEqual(await db.query('SELECT count(*) AS n FROM t'), [{ n: 1 }], 'sigue la fila');
    },
  },
  {
    name: 'CHECK con typeof rechaza decimales en columnas de plata',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute("CREATE TABLE m (amount INTEGER CHECK (typeof(amount) = 'integer'))");
      await db.run('INSERT INTO m VALUES (?)', [100_000]);
      await assertRejects(db.run('INSERT INTO m VALUES (?)', [1.5]), 'decimal');
      await assertRejects(db.run('INSERT INTO m VALUES (?)', ['1.5']), 'decimal como texto');
      await assertRejects(db.run('INSERT INTO m VALUES (?)', ['cien mil']), 'texto');
      // Un entero escrito como texto se guarda como entero (afinidad de columna): queda bien guardado.
      await db.run('INSERT INTO m VALUES (?)', ['250000']);
      assertEqual(
        await db.query('SELECT amount, typeof(amount) AS type FROM m ORDER BY rowid'),
        [
          { amount: 100_000, type: 'integer' },
          { amount: 250_000, type: 'integer' },
        ],
        'filas',
      );
    },
  },
  {
    name: 'changes() cuenta las filas del último UPDATE',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      await db.run('INSERT INTO t (id, n) VALUES (1, 0)');
      await db.run('UPDATE t SET n = 1 WHERE id = ?', [1]);
      assertEqual(await db.query('SELECT changes() AS n'), [{ n: 1 }], 'una fila');
      await db.run('UPDATE t SET n = 1 WHERE id = ?', [9]);
      assertEqual(await db.query('SELECT changes() AS n'), [{ n: 0 }], 'ninguna fila');
    },
  },
  {
    name: 'las llaves foráneas se respetan con PRAGMA foreign_keys = ON',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(`PRAGMA foreign_keys = ON;
        CREATE TABLE p (id TEXT PRIMARY KEY);
        CREATE TABLE c (p_id TEXT NOT NULL REFERENCES p (id));`);
      await assertRejects(db.run("INSERT INTO c VALUES ('x')"), 'llave foránea');
    },
  },
  {
    name: 'ON CONFLICT ... DO UPDATE (upsert) está disponible',
    run: async (db: SqlDriver): Promise<void> => {
      await db.execute(TABLE);
      const upsert =
        'INSERT INTO t (id, n) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET n = excluded.n';
      await db.run(upsert, [1]);
      await db.run(upsert, [2]);
      assertEqual(await db.query('SELECT n FROM t'), [{ n: 2 }], 'upsert');
    },
  },
];
