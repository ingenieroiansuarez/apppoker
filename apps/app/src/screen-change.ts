import { useLayoutEffect } from 'react';

/**
 * Al cambiar de pantalla o de panel (revisión de QA, puntos 12 y 13):
 * - la pantalla nueva abre arriba, no con el scroll de la anterior;
 * - por un instante se ignoran los toques, para que el segundo toque de un doble toque no caiga en el
 *   botón que acaba de aparecer donde estaba el anterior.
 */
const DEFAULT_GUARD_MS = 350;

// En las pruebas los clics llegan seguidos a propósito: ahí la espera es cero, salvo que se pida.
let guardMs = import.meta.env.MODE === 'test' ? 0 : DEFAULT_GUARD_MS;
let heldUntil = 0;

export function setTapGuardMs(ms: number): void {
  guardMs = ms;
}

export function holdTaps(now: number = performance.now()): void {
  heldUntil = now + guardMs;
}

export function tapsHeld(now: number = performance.now()): boolean {
  return now < heldUntil;
}

/** Llamarlo con lo que identifica la pantalla o el panel que se ve. */
export function useScreenChange(screen: unknown): void {
  useLayoutEffect(() => {
    (document.scrollingElement ?? document.documentElement).scrollTop = 0;
    holdTaps();
  }, [screen]);
}
