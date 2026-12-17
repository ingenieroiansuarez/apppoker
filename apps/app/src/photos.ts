import { sha256HexOfBytes } from '@poker/core';

/**
 * Las fotos de los comprobantes. Cada foto se guarda en la carpeta privada de la app con su SHA-256
 * como nombre; ese SHA-256 es el que queda en el movimiento, así la foto no se puede cambiar sin que
 * se note.
 */
export type PhotoSource = 'camera' | 'gallery';

/** De dónde salen los bytes: la cámara o la galería. `null` si el banquero canceló. */
export interface PhotoCapture {
  pick(source: PhotoSource): Promise<Uint8Array | null>;
}

/** Dónde se guardan. */
export interface PhotoFiles {
  write(path: string, bytes: Uint8Array): Promise<void>;
  read(path: string): Promise<Uint8Array | null>;
}

export interface StoredPhoto {
  readonly sha256: string;
  readonly bytes: number;
}

export interface Photos {
  /** Toma o elige una foto, la achica, la guarda y verifica. `null` si se canceló. */
  capture(source: PhotoSource): Promise<StoredPhoto | null>;
  /** La foto para mostrarla en un `<img>`, o `null` si no está en este celular. */
  dataUrl(sha256: string): Promise<string | null>;
}

export const photoPath = (sha256: string): string => `fotos/${sha256}.jpg`;

export function createPhotos(
  capture: PhotoCapture,
  files: PhotoFiles,
  shrink: (bytes: Uint8Array) => Promise<Uint8Array>,
): Photos {
  return {
    async capture(source) {
      const raw = await capture.pick(source);
      if (raw === null) return null;
      const bytes = await shrink(raw);
      const sha256 = sha256HexOfBytes(bytes);
      await files.write(photoPath(sha256), bytes);
      const stored = await files.read(photoPath(sha256));
      if (stored === null || sha256HexOfBytes(stored) !== sha256) {
        throw new Error('La foto no quedó bien guardada. Tómala otra vez.');
      }
      return { sha256, bytes: bytes.length };
    },
    async dataUrl(sha256) {
      const bytes = await files.read(photoPath(sha256));
      return bytes === null ? null : `data:image/jpeg;base64,${bytesToBase64(bytes)}`;
    },
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Lado mayor de la foto guardada: se lee bien un comprobante y pesa unos 200 KB. */
export const MAX_PHOTO_SIDE = 1280;
const SMALL_ENOUGH = 400_000;

/**
 * Achica la foto con un canvas (en el WebView y en el navegador): lado mayor de 1280 px, JPEG al 75 %.
 * Si ya es pequeña, se deja igual.
 */
export async function shrinkJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length <= SMALL_ENOUGH) return bytes;
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('El celular no pudo achicar la foto.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.75);
  });
  if (blob === null) throw new Error('El celular no pudo achicar la foto.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** En la web: un selector de archivos (en el celular abre la cámara) y las fotos en memoria. */
export function createWebPhotos(): Photos {
  const memory = new Map<string, Uint8Array>();
  const capture: PhotoCapture = {
    pick: (source) =>
      new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        if (source === 'camera') input.setAttribute('capture', 'environment');
        input.addEventListener('cancel', () => {
          resolve(null);
        });
        input.addEventListener('change', () => {
          const file = input.files?.[0];
          if (file === undefined) {
            resolve(null);
            return;
          }
          file.arrayBuffer().then((buffer) => {
            resolve(new Uint8Array(buffer));
          }, reject);
        });
        input.click();
      }),
  };
  const files: PhotoFiles = {
    write: (path, bytes) => {
      memory.set(path, bytes);
      return Promise.resolve();
    },
    read: (path) => Promise.resolve(memory.get(path) ?? null),
  };
  return createPhotos(capture, files, shrinkJpeg);
}
