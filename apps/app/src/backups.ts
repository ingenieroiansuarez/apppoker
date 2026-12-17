import type { Dependencies } from '@poker/application';
import {
  exportBackup,
  lastChange,
  parseBackup,
  restoreBackup,
  SqliteUnitOfWork,
  type RestoreResult,
} from '@poker/storage-sqlite';
import { createContext, useContext } from 'react';

/** Dónde quedan los archivos de respaldo. */
export interface BackupFiles {
  /** En el celular sí: Documentos/CuentasPoker. En la web no (cada respaldo sería una descarga). */
  readonly automatic: boolean;
  /** Guarda el texto y devuelve dónde quedó, para decírselo al banquero. */
  save(fileName: string, text: string): Promise<string>;
}

export interface Backups {
  /** Guarda un respaldo con la fecha en el nombre. Devuelve dónde quedó. */
  saveNow(): Promise<string>;
  /** Si algo cambió desde el último, guarda el respaldo automático. Devuelve dónde quedó, o null. */
  autoSave(): Promise<string | null>;
  /** Restaura el texto de un archivo de respaldo (solo en una base vacía). */
  restore(text: string): Promise<RestoreResult>;
  /** Cuándo fue el último respaldo automático, o null. */
  lastAutoSave(): number | null;
  /** Por qué falló el último respaldo automático, o null si salió bien. */
  lastError(): string | null;
}

/** Lo que se recuerda entre aperturas: se borra con la app, a propósito (ver `installId`). */
export interface BackupMemory {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** `2026-12-17-2315`, en la hora del celular. */
export function stamp(at: number): string {
  const d = new Date(at);
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

/**
 * El respaldo de la app sobre la base de SQLite. El automático se llama con un id de instalación:
 * después de reinstalar, Android no deja sobrescribir el archivo que dejó la instalación anterior,
 * así que la nueva escribe el suyo y el viejo queda intacto.
 */
export function createBackups(
  deps: Dependencies,
  files: BackupFiles,
  memory: BackupMemory,
): Backups | null {
  // Sin la base de SQLite (pruebas con una base falsa) no hay respaldo.
  if (!(deps.uow instanceof SqliteUnitOfWork)) return null;
  const uow = deps.uow;
  const installId = (): string => {
    let id = memory.get('installId');
    if (id === null) {
      id = deps.ids.next().slice(-8);
      memory.set('installId', id);
    }
    return id;
  };
  const textNow = async (): Promise<{ text: string; at: number }> => {
    const at = deps.clock.now();
    return { text: JSON.stringify(await exportBackup(uow, at)), at };
  };

  return {
    async saveNow() {
      const { text, at } = await textNow();
      return files.save(`respaldo-${stamp(at)}.json`, text);
    },
    async autoSave() {
      if (!files.automatic) return null;
      try {
        const change = await lastChange(uow);
        if (memory.get('lastChange') === change) return null;
        const { text, at } = await textNow();
        const where = await files.save(`respaldo-automatico-${installId()}.json`, text);
        memory.set('lastChange', change);
        memory.set('lastAutoSave', String(at));
        memory.set('lastError', '');
        return where;
      } catch (error) {
        // Se guarda para mostrarlo en Ajustes: un respaldo que falla en silencio no protege nada.
        memory.set('lastError', error instanceof Error ? error.message : String(error));
        return null;
      }
    },
    async restore(text) {
      const backup = parseBackup(text);
      if (backup === null) return { ok: false, reason: 'INVALID' };
      const result = await restoreBackup(uow, backup, {
        id: deps.ids.next(),
        at: deps.clock.now(),
      });
      if (result.ok) memory.set('lastChange', '');
      return result;
    },
    lastError() {
      const value = memory.get('lastError');
      return value === null || value === '' ? null : value;
    },
    lastAutoSave() {
      const value = memory.get('lastAutoSave');
      return value === null ? null : Number(value);
    },
  };
}

/** `localStorage` del WebView: vive con los datos de la app y se va al desinstalarla. */
export const localMemory: BackupMemory = {
  get: (key) => localStorage.getItem(`respaldo.${key}`),
  set: (key, value) => {
    localStorage.setItem(`respaldo.${key}`, value);
  },
};

/** En la web: cada respaldo es una descarga del navegador. */
export const webBackupFiles: BackupFiles = {
  automatic: false,
  save(fileName, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    return Promise.resolve(`Descargas/${fileName}`);
  },
};

const BackupsContext = createContext<Backups | null>(null);

export const BackupsProvider = BackupsContext.Provider;

/** El respaldo. `null` solo en pruebas que no lo usan. */
export function useBackups(): Backups | null {
  return useContext(BackupsContext);
}

export const RESTORE_MESSAGES: Record<Exclude<RestoreResult, { ok: true }>['reason'], string> = {
  INVALID: 'Ese archivo no es un respaldo de Cuentas Póker, o está dañado.',
  NEWER_SCHEMA: 'Ese respaldo es de una versión más nueva de la app. Actualiza la app primero.',
  NOT_EMPTY:
    'Este celular ya tiene jugadores o mesas. Un respaldo solo se restaura en una app nueva, para no mezclar ni borrar nada.',
};
