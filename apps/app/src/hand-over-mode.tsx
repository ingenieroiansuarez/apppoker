import { createContext, useContext, useEffect } from 'react';

/**
 * Modo "el celular lo tiene el jugador" (docs/01): mientras alguna pantalla lo pida, la app no muestra
 * las pestañas ni nada del banquero. Cada pantalla que lo pide lo suelta al desmontarse; por eso es un
 * contador y no un sí o no.
 */
const HandOverModeContext = createContext<() => () => void>(() => () => undefined);

export const HandOverModeProvider = HandOverModeContext.Provider;

/** Mientras `active` sea verdadero (y la pantalla esté montada), se ocultan las pestañas. */
export function useHandOverMode(active: boolean): void {
  const hold = useContext(HandOverModeContext);
  useEffect(() => (active ? hold() : undefined), [active, hold]);
}
