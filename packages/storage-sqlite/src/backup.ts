import { sha256HexOfText } from '@poker/core';
import type { SqlDriver, SqlRow, SqlValue } from './driver';
import { schemaVersion } from './migrate';
import type { SqliteUnitOfWork } from './unit-of-work';

/**
 * Respaldo de toda la base en un archivo JSON (docs/02, "Respaldo"; DT-014).
 *
 * - Lleva todas las tablas menos `schema_migrations`, la versión del esquema y una huella SHA-256 de
 *   las filas para detectar un archivo dañado o editado.
 * - Se restaura solo en una base sin jugadores ni partidas (un celular nuevo o una instalación
 *   nueva): nada se borra, así que no hay "reemplazar" ni "mezclar".
 * - Lleva los PIN como están guardados (PBKDF2 con sal), nunca en claro.
 */
export const BACKUP_FORMAT = 'cuentas-poker-respaldo';
export const BACKUP_VERSION = 1;

/** En el orden en que se insertan: cada tabla después de las que referencia. */
export const BACKUP_TABLES = [
  'settings',
  'sessions',
  'session_clocks',
  'players',
  'session_players',
  'transactions',
  'expenses',
  'expense_shares',
  'payouts',
  'debts',
  'debt_payments',
  'audit_log',
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Tablas que llegaron después del primer formato: un respaldo viejo no las trae y se toman vacías. */
const ADDED_LATER: readonly BackupTable[] = ['session_clocks'];

export interface Backup {
  readonly format: typeof BACKUP_FORMAT;
  readonly version: typeof BACKUP_VERSION;
  readonly schemaVersion: number;
  readonly createdAt: number;
  readonly tables: Readonly<Record<BackupTable, readonly SqlRow[]>>;
  /** SHA-256 de `JSON.stringify(tables)`. */
  readonly checksum: string;
}

export type RestoreFailure =
  /** No es un respaldo de esta app, o está dañado o editado. */
  | 'INVALID'
  /** Lo hizo una versión más nueva de la app. */
  | 'NEWER_SCHEMA'
  /** Esta base ya tiene jugadores o partidas. */
  | 'NOT_EMPTY';

export type RestoreResult =
  | { readonly ok: true; readonly players: number; readonly sessions: number }
  | { readonly ok: false; readonly reason: RestoreFailure };

const checksumOf = (tables: Backup['tables']): string => sha256HexOfText(JSON.stringify(tables));

/** Toma una foto de toda la base, en la misma fila que los casos de uso. */
export function exportBackup(uow: SqliteUnitOfWork, now: number): Promise<Backup> {
  return uow.exclusive(async (driver) => {
    const tables = {} as Record<BackupTable, SqlRow[]>;
    // Una consulta a la vez: el plugin del celular no admite consultas en paralelo.
    for (const table of BACKUP_TABLES) {
      tables[table] = await driver.query(`SELECT * FROM ${table} ORDER BY rowid`);
    }
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      schemaVersion: await schemaVersion(driver),
      createdAt: now,
      tables,
      checksum: checksumOf(tables),
    };
  });
}

/** Una "huella" barata de la base: cambia con cada caso de uso, porque todos auditan. */
export function lastChange(uow: SqliteUnitOfWork): Promise<string> {
  return uow.exclusive(async (driver) => {
    const [row] = await driver.query('SELECT count(*) AS n, max(at) AS at FROM audit_log');
    return `${String(row?.['n'] ?? 0)}:${String(row?.['at'] ?? 0)}`;
  });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isSqlValue = (value: unknown): value is SqlValue =>
  value === null ||
  typeof value === 'string' ||
  (typeof value === 'number' && Number.isFinite(value));

/** Lee el texto de un archivo de respaldo. `null` si no es un respaldo válido de esta app. */
export function parseBackup(text: string): Backup | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  if (data['format'] !== BACKUP_FORMAT || data['version'] !== BACKUP_VERSION) return null;
  if (typeof data['schemaVersion'] !== 'number' || !Number.isInteger(data['schemaVersion']))
    return null;
  if (typeof data['createdAt'] !== 'number' || typeof data['checksum'] !== 'string') return null;
  const tables = data['tables'];
  if (!isObject(tables)) return null;
  for (const table of BACKUP_TABLES) {
    const rows = tables[table] ?? (ADDED_LATER.includes(table) ? [] : undefined);
    if (!Array.isArray(rows)) return null;
    for (const row of rows) {
      if (!isObject(row) || !Object.values(row).every(isSqlValue)) return null;
    }
  }
  const backup = data as unknown as Backup;
  if (checksumOf(backup.tables) !== backup.checksum) return null;
  // La huella se revisa con las tablas tal como vinieron; después se completan las que faltan.
  const given = backup.tables as Partial<Record<BackupTable, readonly SqlRow[]>>;
  const complete = { ...backup.tables } as Record<BackupTable, readonly SqlRow[]>;
  for (const table of ADDED_LATER) complete[table] = given[table] ?? [];
  return { ...backup, tables: complete };
}

async function columnsOf(driver: SqlDriver, table: BackupTable): Promise<Set<string>> {
  const rows = await driver.query(`PRAGMA table_info(${table})`);
  return new Set(rows.map((row) => String(row['name'])));
}

async function insertRow(
  driver: SqlDriver,
  table: BackupTable,
  allowed: Set<string>,
  row: SqlRow,
): Promise<boolean> {
  const columns = Object.keys(row);
  // Los nombres de columna salen del archivo: solo se aceptan los que la tabla tiene de verdad.
  if (columns.length === 0 || !columns.every((column) => allowed.has(column))) return false;
  await driver.run(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    columns.map((column) => row[column] ?? null),
  );
  return true;
}

/** Lo que cambia del estado de la partida al final, para que los triggers dejen meter sus filas. */
const SESSION_FINAL_STATE = ['status', 'settling_at', 'closed_at', 'ledger_hash'] as const;

class InvalidBackup extends Error {}

/**
 * Restaura un respaldo en una base sin jugadores ni partidas. Todo o nada: si algo falla, la base
 * queda como estaba. Las partidas entran abiertas y al final se ponen en su estado (cerrada, con
 * huella), porque una partida cerrada no admite filas nuevas.
 */
export function restoreBackup(
  uow: SqliteUnitOfWork,
  backup: Backup,
  audit: { readonly id: string; readonly at: number },
): Promise<RestoreResult> {
  return uow
    .exclusive(async (driver): Promise<RestoreResult> => {
      if (backup.schemaVersion > (await schemaVersion(driver))) {
        return { ok: false, reason: 'NEWER_SCHEMA' };
      }
      const [players] = await driver.query('SELECT count(*) AS n FROM players');
      const [sessions] = await driver.query('SELECT count(*) AS n FROM sessions');
      if (Number(players?.['n']) > 0 || Number(sessions?.['n']) > 0)
        return { ok: false, reason: 'NOT_EMPTY' };

      for (const table of BACKUP_TABLES) {
        const allowed = await columnsOf(driver, table);
        for (const original of backup.tables[table]) {
          let row = original;
          if (table === 'settings') {
            const [existing] = await driver.query('SELECT count(*) AS n FROM settings');
            if (Number(existing?.['n']) > 0) {
              const columns = Object.keys(row).filter((column) => column !== 'id');
              if (!columns.every((column) => allowed.has(column))) throw new InvalidBackup();
              await driver.run(
                `UPDATE settings SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = 1`,
                columns.map((column) => row[column] ?? null),
              );
              continue;
            }
          }
          if (table === 'sessions') {
            row = { ...row, status: 'open', settling_at: null, closed_at: null, ledger_hash: null };
          }
          if (!(await insertRow(driver, table, allowed, row))) throw new InvalidBackup();
        }
      }
      for (const session of backup.tables.sessions) {
        await driver.run(
          `UPDATE sessions SET ${SESSION_FINAL_STATE.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
          [...SESSION_FINAL_STATE.map((column) => session[column] ?? null), session['id'] ?? null],
        );
      }
      await driver.run(
        `INSERT INTO audit_log (id, at, actor_kind, action, entity_type, entity_id, before_json, after_json)
         VALUES (?, ?, 'banker', 'backup.restore', 'backup', ?, 'null', ?)`,
        [
          audit.id,
          audit.at,
          backup.checksum,
          JSON.stringify({ createdAt: backup.createdAt, schemaVersion: backup.schemaVersion }),
        ],
      );
      return {
        ok: true,
        players: backup.tables.players.length,
        sessions: backup.tables.sessions.length,
      };
    })
    .catch((error: unknown) => {
      // Un archivo que no cuadra con el esquema (columnas o datos que violan las reglas) es un
      // respaldo inválido; la transacción ya se deshizo.
      if (error instanceof Error) return { ok: false, reason: 'INVALID' } as const;
      throw error;
    });
}
