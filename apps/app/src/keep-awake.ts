import { createContext, useContext, useEffect } from 'react';

/**
 * Pantalla encendida mientras hay una mesa abierta a la vista (revisión de QA, punto 26): el celular
 * no se apaga en medio de la noche. En el celular lo hace `native/android-keep-awake.ts`; en la web no
 * hace nada.
 */
export interface ScreenAwake {
  set(awake: boolean): Promise<void>;
}

const ScreenAwakeContext = createContext<ScreenAwake | null>(null);

export const ScreenAwakeProvider = ScreenAwakeContext.Provider;

export function useKeepAwake(active: boolean): void {
  const screen = useContext(ScreenAwakeContext);
  useEffect(() => {
    if (screen === null || !active) return undefined;
    // Si falla, la app sigue: solo es la pantalla.
    screen.set(true).catch(() => undefined);
    return () => {
      screen.set(false).catch(() => undefined);
    };
  }, [screen, active]);
}
