/**
 * La vibración corta que confirma un toque (pulido 17-dic-2026). En la web no hace nada; en el celular
 * `main.tsx` registra el plugin nativo con `setHaptics`. Nunca vibra más de una vez cada 50 ms, para que
 * una ráfaga de fichas no se sienta como un zumbido.
 */
export type HapticKind = 'tap' | 'select' | 'land' | 'success' | 'warning' | 'error' | 'heavy';

export type HapticsDriver = (kind: HapticKind) => void;

let driver: HapticsDriver | null = null;
let lastAt = Number.NEGATIVE_INFINITY;
const MIN_GAP_MS = 50;

export function setHaptics(next: HapticsDriver | null): void {
  driver = next;
  lastAt = Number.NEGATIVE_INFINITY;
}

export function haptic(kind: HapticKind, now: number = performance.now()): void {
  if (driver === null || now - lastAt < MIN_GAP_MS) return;
  lastAt = now;
  try {
    driver(kind);
  } catch {
    // Una vibración que falla no puede tumbar un toque.
  }
}
