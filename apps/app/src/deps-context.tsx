import type { Dependencies } from '@poker/application';
import type { Photos } from './photos';
import { createContext, useContext } from 'react';

const DepsContext = createContext<Dependencies | null>(null);

export const DepsProvider = DepsContext.Provider;

/** Las dependencias de los casos de uso (base, hora, ids, PIN). */
export function useDeps(): Dependencies {
  const deps = useContext(DepsContext);
  if (deps === null) throw new Error('useDeps se usó fuera de DepsProvider');
  return deps;
}

const PhotosContext = createContext<Photos | null>(null);

export const PhotosProvider = PhotosContext.Provider;

/** La cámara, la galería y las fotos guardadas. */
export function usePhotos(): Photos {
  const photos = useContext(PhotosContext);
  if (photos === null) throw new Error('usePhotos se usó fuera de PhotosProvider');
  return photos;
}
