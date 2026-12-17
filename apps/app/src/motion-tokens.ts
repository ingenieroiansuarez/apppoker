/**
 * Los tokens de movimiento (ver DESIGN.md, "Movimiento"). Tres springs reconocibles en toda la app y
 * las curvas de entrada y salida. Lo que sale va más rápido que lo que entra.
 */
export const spring = {
  /** Pestañas, interruptores, el botón al soltarlo. */
  snappy: { type: 'spring', stiffness: 520, damping: 38, mass: 1 },
  /** Pantallas y paneles. */
  panel: { type: 'spring', stiffness: 380, damping: 36, mass: 0.9 },
  /** Fichas que caen, los puntos del PIN. */
  bouncy: { type: 'spring', stiffness: 600, damping: 18, mass: 0.7 },
  /** Avisos y tarjetas. */
  soft: { type: 'spring', stiffness: 260, damping: 26 },
} as const;

export const ease = {
  out: [0.22, 1, 0.36, 1],
  in: [0.64, 0, 0.78, 0],
  inout: [0.65, 0, 0.35, 1],
} as const;
