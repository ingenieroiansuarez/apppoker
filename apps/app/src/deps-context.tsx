import type { Dependencies } from '@poker/application';
import { createContext, useContext } from 'react';

const DepsContext = createContext<Dependencies | null>(null);

export const DepsProvider = DepsContext.Provider;

/** Las dependencias de los casos de uso (base, hora, ids, PIN). */
export function useDeps(): Dependencies {
  const deps = useContext(DepsContext);
  if (deps === null) throw new Error('useDeps se usó fuera de DepsProvider');
  return deps;
}
