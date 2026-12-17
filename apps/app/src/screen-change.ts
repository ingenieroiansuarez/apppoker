import { useLayoutEffect, useRef } from 'react';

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
  const first = useRef(true);
  useLayoutEffect(() => {
    (document.scrollingElement ?? document.documentElement).scrollTop = 0;
    holdTaps();
    if (first.current) {
      first.current = false;
      return;
    }
    focusTitle();
  }, [screen]);
}

/**
 * Lleva el foco al título de la pantalla nueva, para que TalkBack la anuncie (revisión de QA, punto 24).
 * Si no hay título, no mueve nada.
 */
export function focusTitle(): void {
  const title = document.querySelector<HTMLElement>('main h2, main h1');
  if (title === null) return;
  if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
  title.focus({ preventScroll: true });
}
