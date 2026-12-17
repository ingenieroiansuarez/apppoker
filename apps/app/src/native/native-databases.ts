import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { SqlDriver } from '@poker/storage-sqlite';
import { CapacitorSqliteDriver } from './capacitor-sqlite-driver';

const sqlite = new SQLiteConnection(CapacitorSQLite);
const scratch: string[] = [];
let counter = 0;

/**
 * Abre una base nueva y vacía para un chequeo del autodiagnóstico. Lleva un nombre único, así nunca
 * toca la base de la plata.
 */
export async function openScratchDatabase(): Promise<SqlDriver> {
  counter += 1;
  const name = `autodiagnostico-${String(Date.now())}-${String(counter)}`;
  const connection = await sqlite.createConnection(name, false, 'no-encryption', 1, false);
  await connection.open();
  scratch.push(name);
  return new CapacitorSqliteDriver(connection);
}

/**
 * Cierra y borra los archivos de las bases de prueba. No es la regla de "nada se borra": esas bases
 * solo existen para el autodiagnóstico y no tienen datos de nadie. Si algo falla, se sigue.
 */
export async function discardScratchDatabases(): Promise<void> {
  for (const name of scratch.splice(0)) {
    try {
      const connection = await sqlite.retrieveConnection(name, false);
      await connection.delete();
    } catch {
      // Queda un archivo de prueba; no afecta nada.
    }
    try {
      await sqlite.closeConnection(name, false);
    } catch {
      // Ya estaba cerrada.
    }
  }
}

/** El nombre de la base de la plata. No se cambia nunca: cambiarlo dejaría los datos atrás. */
export const MAIN_DATABASE = 'cuentas_poker';

/** Abre (o crea) la base de la plata, que vive en el almacenamiento privado de la app. */
export async function openMainDatabase(): Promise<SqlDriver> {
  const existing = await sqlite.isConnection(MAIN_DATABASE, false);
  const connection =
    existing.result === true
      ? await sqlite.retrieveConnection(MAIN_DATABASE, false)
      : await sqlite.createConnection(MAIN_DATABASE, false, 'no-encryption', 1, false);
  if ((await connection.isDBOpen()).result !== true) await connection.open();
  return new CapacitorSqliteDriver(connection);
}
