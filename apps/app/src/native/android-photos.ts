import { Camera, MediaTypeSelection } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import {
  base64ToBytes,
  bytesToBase64,
  createPhotos,
  shrinkJpeg,
  type PhotoCapture,
  type PhotoFiles,
  type Photos,
} from '../photos';

/** La cámara ya entrega la foto achicada; `shrinkJpeg` es la red de seguridad. */
const CAMERA_OPTIONS = {
  quality: 70,
  targetWidth: 1280,
  targetHeight: 1280,
  correctOrientation: true,
} as const;

/** El plugin rechaza la promesa cuando el banquero cancela; eso no es un error. */
const isCancel = (error: unknown): boolean =>
  error instanceof Error && /cancel/i.test(error.message);

async function readUri(uri: string | undefined): Promise<Uint8Array> {
  if (uri === undefined) throw new Error('La cámara no devolvió la foto.');
  const file = await Filesystem.readFile({ path: uri });
  return typeof file.data === 'string'
    ? base64ToBytes(file.data)
    : new Uint8Array(await file.data.arrayBuffer());
}

const capture: PhotoCapture = {
  async pick(source) {
    try {
      if (source === 'camera') {
        const permission = await Camera.requestPermissions({ permissions: ['camera'] });
        if (permission.camera !== 'granted') {
          throw new Error('La app no tiene permiso de cámara. Dáselo en los ajustes del celular.');
        }
        const photo = await Camera.takePhoto({ ...CAMERA_OPTIONS, saveToGallery: false });
        return await readUri(photo.uri);
      }
      const picked = await Camera.chooseFromGallery({
        ...CAMERA_OPTIONS,
        mediaType: MediaTypeSelection.Photo,
        allowMultipleSelection: false,
        limit: 1,
      });
      const first = picked.results[0];
      return first === undefined ? null : await readUri(first.uri);
    } catch (error) {
      if (isCancel(error)) return null;
      throw error;
    }
  },
};

const files: PhotoFiles = {
  async write(path, bytes) {
    await Filesystem.writeFile({
      path,
      data: bytesToBase64(bytes),
      directory: Directory.Data,
      recursive: true,
    });
  },
  async read(path) {
    try {
      const file = await Filesystem.readFile({ path, directory: Directory.Data });
      return typeof file.data === 'string'
        ? base64ToBytes(file.data)
        : new Uint8Array(await file.data.arrayBuffer());
    } catch {
      return null;
    }
  },
};

/** Las fotos en el celular: carpeta privada de la app (no la galería). */
export const androidPhotos: Photos = createPhotos(capture, files, shrinkJpeg);
