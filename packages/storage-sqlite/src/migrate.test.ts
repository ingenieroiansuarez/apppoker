import { describe, expect, it } from 'vitest';
import { migrate, schemaVersion } from './migrate';
import { MIGRATIONS } from './migrations';
import { SqlJsDriver } from './sql-js-driver';

const NOW = 1_765_000_000_000;
/** Una versión después de la última real, para las migraciones de prueba. */
const NEXT = MIGRATIONS.length + 1;

describe('migraciones', () => {
  it('una base nueva queda en la última versión, con su registro', async () => {
    const driver = await SqlJsDriver.open();
    expect(await schemaVersion(driver)).toBe(0);
    expect(await migrate(driver, NOW)).toBe(MIGRATIONS.length);
    expect(await driver.query('SELECT version, name, applied_at FROM schema_migrations')).toEqual(
      MIGRATIONS.map((m) => ({ version: m.version, name: m.name, applied_at: NOW })),
    );
  });

  it('correrlas otra vez no hace nada', async () => {
    const driver = await SqlJsDriver.open();
    await migrate(driver, NOW);
    expect(await migrate(driver, NOW + 1)).toBe(MIGRATIONS.length);
    expect(await driver.query('SELECT count(*) AS n FROM schema_migrations')).toEqual([
      { n: MIGRATIONS.length },
    ]);
  });

  it('crea todas las tablas del modelo', async () => {
    const driver = await SqlJsDriver.open();
    await migrate(driver, NOW);
    const tables = await driver.query(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    expect(tables.map((t) => t['name'])).toEqual([
      'audit_log',
      'debt_payments',
      'debts',
      'expense_shares',
      'expenses',
      'payouts',
      'players',
      'schema_migrations',
      'session_clocks',
      'session_players',
      'sessions',
      'settings',
      'transactions',
    ]);
  });

  it('aplica desde la versión anterior solo lo nuevo (prueba desde una base vieja)', async () => {
    const driver = await SqlJsDriver.open();
    await migrate(driver, NOW, MIGRATIONS.slice(0, 1));
    await driver.run(
      'INSERT INTO players (id, name, active, created_at, failed_attempts) VALUES (?, ?, 1, ?, 0)',
      ['p1', 'Ana', NOW],
    );
    await driver.execute(`
      INSERT INTO sessions (id, type, status, house_fee, buy_in_amount, buy_in_chips, payout_bps, created_at)
        VALUES ('s1', 'cash_game', 'open', 100000, 100000, 10000, '[]', ${String(NOW)});
      INSERT INTO transactions (id, session_id, player_id, kind, amount, chips, method, photo_sha256,
          created_at, confirmed_at, authorized_at)
        VALUES ('t1', 's1', 'p1', 'buy_in', 100000, 10000, 'cash', '${'a'.repeat(64)}', 1, 2, 3);
    `);
    const next = [
      ...MIGRATIONS,
      { version: NEXT, name: 'prueba', sql: 'CREATE TABLE extra (x INTEGER);' },
    ];
    expect(await migrate(driver, NOW + 1, next)).toBe(NEXT);
    // El jugador viejo sigue ahí y queda como jugador del grupo (sin mesa sencilla).
    expect(await driver.query('SELECT name, session_id FROM players')).toEqual([
      { name: 'Ana', session_id: null },
    ]);
    // La tabla de movimientos se reconstruye sin perder nada; la mesa vieja no es sencilla.
    expect(
      await driver.query('SELECT id, amount, confirmed_at, authorized_at FROM transactions'),
    ).toEqual([{ id: 't1', amount: 100000, confirmed_at: 2, authorized_at: 3 }]);
    expect(await driver.query('SELECT simple FROM sessions')).toEqual([{ simple: 0 }]);
    expect(
      await driver.query('SELECT version, applied_at FROM schema_migrations ORDER BY version'),
    ).toEqual(
      next.map((m) => ({ version: m.version, applied_at: m.version === 1 ? NOW : NOW + 1 })),
    );
  });

  it('si una migración falla, la base queda completa en la versión anterior', async () => {
    const driver = await SqlJsDriver.open();
    const broken = [
      ...MIGRATIONS,
      {
        version: NEXT,
        name: 'rota',
        sql: 'CREATE TABLE a (x INTEGER); CREATE TABLE a (x INTEGER);',
      },
    ];
    await expect(migrate(driver, NOW, broken)).rejects.toThrow('already exists');
    expect(await schemaVersion(driver)).toBe(MIGRATIONS.length);
    expect(await driver.query("SELECT name FROM sqlite_master WHERE name = 'a'")).toEqual([]);
  });

  it('no abre una base de una versión más nueva de la app', async () => {
    const driver = await SqlJsDriver.open();
    await migrate(driver, NOW, [
      ...MIGRATIONS,
      { version: NEXT, name: 'futura', sql: 'SELECT 1;' },
    ]);
    await expect(migrate(driver, NOW)).rejects.toThrow('versión más nueva');
  });

  it('rechaza migraciones fuera de orden', async () => {
    const driver = await SqlJsDriver.open();
    await expect(
      migrate(driver, NOW, [{ version: 2, name: 'x', sql: 'SELECT 1;' }]),
    ).rejects.toThrow('fuera de orden');
  });

  it('sin migraciones la base queda en la versión 0', async () => {
    expect(await migrate(await SqlJsDriver.open(), NOW, [])).toBe(0);
  });
});
