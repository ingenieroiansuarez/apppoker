import {
  configureClock,
  createSimpleCashGame,
  getClock,
  getSessionView,
  listPlayers,
  listSessions,
  runClock,
} from '@poker/application';
import { generateBlindStructure, sha256HexOfText } from '@poker/core';
import { playCase1Night } from '@poker/application/testing';
import { describe, expect, it } from 'vitest';
import {
  BACKUP_TABLES,
  exportBackup,
  lastChange,
  parseBackup,
  restoreBackup,
  type Backup,
} from './backup';
import { createSqliteTestDependencies } from './testing';

const NOW = 1_766_000_000_000;
const AUDIT = { id: '0190f000-0000-7000-8000-000000000001', at: NOW };

async function backupOfCase1Night(): Promise<{ backup: Backup; hash: string | null }> {
  const deps = await createSqliteTestDependencies();
  await deps.driver.run(
    `INSERT INTO settings (id, house_name, default_house_fee, default_chip_value, nequi_account, banker_pin, banker_failed_attempts)
     VALUES (1, 'Donde Jaime', 100000, 10, '3001112222', 'pbkdf2$hash', 0)`,
  );
  const night = await playCase1Night(deps, { leaveUnpaid: 'B' });
  return { backup: await exportBackup(deps.sqlite, NOW), hash: night.closed.ledgerHash };
}

const roundTrip = (backup: Backup): Backup | null => parseBackup(JSON.stringify(backup));

describe('respaldo', () => {
  it('lleva todas las tablas, la versión del esquema y una huella que se verifica', async () => {
    const { backup } = await backupOfCase1Night();
    expect(Object.keys(backup.tables)).toEqual([...BACKUP_TABLES]);
    expect(backup.schemaVersion).toBeGreaterThanOrEqual(2);
    expect(backup.tables.audit_log.length).toBeGreaterThan(10);
    expect(roundTrip(backup)).toEqual(backup);
  });

  it('se restaura en una base vacía y da la misma noche, con la misma huella', async () => {
    const { backup, hash } = await backupOfCase1Night();
    const fresh = await createSqliteTestDependencies();
    const parsed = roundTrip(backup);
    if (parsed === null) throw new Error('respaldo inválido');

    const result = await restoreBackup(fresh.sqlite, parsed, AUDIT);
    expect(result).toEqual({ ok: true, players: backup.tables.players.length, sessions: 1 });

    const [summary] = await listSessions(fresh);
    expect(summary?.session.status).toBe('closed');
    expect(summary?.session.ledgerHash).toBe(hash);
    expect(await listPlayers(fresh)).toHaveLength(backup.tables.players.length);
    const view = await getSessionView(fresh, summary?.session.id ?? '');
    expect(view.ok).toBe(true);

    // Lo restaurado queda igual a lo respaldado, más el registro de la restauración.
    const again = await exportBackup(fresh.sqlite, NOW);
    for (const table of BACKUP_TABLES.filter((t) => t !== 'audit_log')) {
      expect(again.tables[table]).toEqual(backup.tables[table]);
    }
    expect(again.tables.audit_log.at(-1)).toMatchObject({ action: 'backup.restore' });
    // Y la partida cerrada sigue protegida.
    await expect(
      fresh.driver.run('UPDATE sessions SET house_fee = 0 WHERE id = ?', [
        summary?.session.id ?? '',
      ]),
    ).rejects.toThrow('La partida está cerrada');
  });

  it('no se restaura encima de datos: nada se borra ni se mezcla', async () => {
    const { backup } = await backupOfCase1Night();
    const busy = await createSqliteTestDependencies();
    await playCase1Night(busy);
    const before = await lastChange(busy.sqlite);
    expect(await restoreBackup(busy.sqlite, backup, AUDIT)).toEqual({
      ok: false,
      reason: 'NOT_EMPTY',
    });
    expect(await lastChange(busy.sqlite)).toBe(before);
  });

  it('rechaza un respaldo de una versión más nueva de la app', async () => {
    const { backup } = await backupOfCase1Night();
    const fresh = await createSqliteTestDependencies();
    expect(await restoreBackup(fresh.sqlite, { ...backup, schemaVersion: 999 }, AUDIT)).toEqual({
      ok: false,
      reason: 'NEWER_SCHEMA',
    });
  });

  it('rechaza un archivo que no es un respaldo, o que fue editado', async () => {
    const { backup } = await backupOfCase1Night();
    expect(parseBackup('no es json')).toBeNull();
    expect(parseBackup('[]')).toBeNull();
    expect(parseBackup(JSON.stringify({ ...backup, format: 'otra-app' }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...backup, version: 2 }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...backup, schemaVersion: 'dos' }))).toBeNull();
    const withoutPlayers: Record<string, unknown> = { ...backup.tables };
    delete withoutPlayers['players'];
    expect(parseBackup(JSON.stringify({ ...backup, tables: withoutPlayers }))).toBeNull();
    const edited = structuredClone(backup) as unknown as {
      tables: { transactions: { amount: number }[] };
    };
    edited.tables.transactions[0]!.amount += 1;
    expect(parseBackup(JSON.stringify(edited))).toBeNull();
    const nested = structuredClone(backup) as unknown as { tables: { players: unknown[] } };
    nested.tables.players[0] = { id: { raro: true } };
    expect(parseBackup(JSON.stringify(nested))).toBeNull();
  });

  it('una columna que no existe o un dato que viola las reglas no deja nada a medias', async () => {
    const { backup } = await backupOfCase1Night();
    const withColumn: Backup = {
      ...backup,
      tables: {
        ...backup.tables,
        players: [{ ...backup.tables.players[0], 'id) VALUES (1); --': 'x' }],
      },
    };
    const fresh = await createSqliteTestDependencies();
    const before = await lastChange(fresh.sqlite);
    expect(await restoreBackup(fresh.sqlite, withColumn, AUDIT)).toEqual({
      ok: false,
      reason: 'INVALID',
    });
    const broken: Backup = {
      ...backup,
      tables: {
        ...backup.tables,
        transactions: [{ ...backup.tables.transactions[0], amount: 1.5 }],
      },
    };
    expect(await restoreBackup(fresh.sqlite, broken, AUDIT)).toEqual({
      ok: false,
      reason: 'INVALID',
    });
    expect(await lastChange(fresh.sqlite)).toBe(before);
    expect(await listPlayers(fresh)).toEqual([]);
  });

  it('restaura también sobre una base que ya tiene el PIN del banquero (pasa el del respaldo)', async () => {
    const { backup } = await backupOfCase1Night();
    const fresh = await createSqliteTestDependencies();
    await fresh.driver.run(
      `INSERT INTO settings (id, house_name, default_house_fee, default_chip_value, banker_pin, banker_failed_attempts)
       VALUES (1, 'Nueva', 0, 10, 'otro', 0)`,
    );
    expect((await restoreBackup(fresh.sqlite, backup, AUDIT)).ok).toBe(true);
    const [settings] = await fresh.driver.query('SELECT * FROM settings');
    expect(backup.tables.settings).toHaveLength(1);
    expect(settings).toEqual(backup.tables.settings[0]);
  });

  it('la huella barata cambia con cada caso de uso', async () => {
    const deps = await createSqliteTestDependencies();
    const empty = await lastChange(deps.sqlite);
    await playCase1Night(deps);
    expect(await lastChange(deps.sqlite)).not.toBe(empty);
  });

  it('lleva el reloj de ciegas de la mesa, y vuelve igual', async () => {
    const deps = await createSqliteTestDependencies();
    const session = await createSimpleCashGame(deps, {
      houseFee: 0,
      buyIn: { amount: 50_000, chips: 5_000 },
      rebuy: null,
      playerCount: 3,
    });
    if (!session.ok) throw new Error('mesa');
    const levels = generateBlindStructure({
      startingSmallBlind: 50,
      levels: 4,
      minutesPerLevel: 20,
      breakEvery: 2,
      breakMinutes: 10,
    });
    await configureClock(deps, { sessionId: session.value.id, levels, warningSeconds: 60 });
    await runClock(deps, { sessionId: session.value.id, action: { kind: 'start' } });
    const clock = await getClock(deps, session.value.id);

    const backup = roundTrip(await exportBackup(deps.sqlite, NOW));
    if (backup === null) throw new Error('respaldo inválido');
    const fresh = await createSqliteTestDependencies();
    expect((await restoreBackup(fresh.sqlite, backup, AUDIT)).ok).toBe(true);
    expect(await getClock(fresh, session.value.id)).toEqual(clock);
  });

  it('un respaldo de antes del reloj se sigue pudiendo leer', async () => {
    const { backup } = await backupOfCase1Night();
    const older: Partial<Record<string, unknown>> = { ...backup.tables };
    delete older['session_clocks'];
    const file = { ...backup, tables: older, checksum: sha256HexOfText(JSON.stringify(older)) };
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed?.tables.session_clocks).toEqual([]);
    const fresh = await createSqliteTestDependencies();
    if (parsed === null) throw new Error('respaldo inválido');
    expect((await restoreBackup(fresh.sqlite, parsed, AUDIT)).ok).toBe(true);
  });
});
