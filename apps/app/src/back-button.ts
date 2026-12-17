import { useEffect, useRef } from 'react';

/**
 * El botón o gesto Atrás de Android (revisión de QA, punto 14). Antes cerraba la app, incluso en medio
 * de la foto o del PIN. Ahora cada pantalla dice qué hace Atrás; gana el nivel más hondo que esté a la
 * vista. Si nadie lo atiende, la app se minimiza (no se cierra).
 *
 * Los niveles son explícitos porque React monta los hijos antes que los padres.
 */
export const BACK_LEVEL = {
  /** Las pestañas: volver a Mesas. */
  app: 0,
  /** Dentro de una pestaña (Mesas, Jugadores): volver a la lista. */
  tab: 1,
  /** Dentro de una mesa: volver a la mesa. */
  table: 2,
  /** Un movimiento a medias. */
  flow: 3,
  /** El celular lo tiene el jugador: Atrás no hace nada. */
  handOver: 4,
} as const;

interface Entry {
  readonly level: number;
  readonly order: number;
  readonly handle: () => void;
}

const entries = new Set<Entry>();
let counter = 0;

/** Atiende un Atrás. Devuelve `false` si nadie lo atendió (entonces la app se minimiza). */
export function handleBack(): boolean {
  let top: Entry | null = null;
  for (const entry of entries) {
    if (
      top === null ||
      entry.level > top.level ||
      (entry.level === top.level && entry.order > top.order)
    ) {
      top = entry;
    }
  }
  if (top === null) return false;
  top.handle();
  return true;
}

/** Mientras la pantalla esté montada y `handler` no sea null, Atrás hace eso. */
export function useBackHandler(level: number, handler: (() => void) | null): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  const active = handler !== null;
  useEffect(() => {
    if (!active) return undefined;
    counter += 1;
    const entry: Entry = { level, order: counter, handle: () => latest.current?.() };
    entries.add(entry);
    return () => {
      entries.delete(entry);
    };
  }, [level, active]);
}
