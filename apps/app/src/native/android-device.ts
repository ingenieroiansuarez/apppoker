import { Camera } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { sha256HexOfBytes } from '@poker/core';
import type { AlarmCheck, DeviceServices, PhotoCheck } from '../device';

/** Canal de las alarmas: importancia máxima, con sonido y vibración, visible en la pantalla bloqueada. */
const ALARM_CHANNEL = 'alarmas';
/** Segundos hasta la primera notificación de prueba: tiempo para apagar la pantalla. */
const FIRST_ALARM_AFTER_SECONDS = 30;
const SECONDS_BETWEEN_ALARMS = 10;

/** La cámara, el disco y las notificaciones del celular (Capacitor). */
export const androidDevice: DeviceServices = {
  async takeAndStorePhoto(): Promise<PhotoCheck> {
    const permission = await Camera.requestPermissions({ permissions: ['camera'] });
    if (permission.camera !== 'granted') throw new Error('Sin permiso de cámara.');

    const photo = await Camera.takePhoto({ quality: 70, targetWidth: 1600, saveToGallery: false });
    if (photo.uri === undefined) throw new Error('La cámara no devolvió la foto.');

    const taken = await Filesystem.readFile({ path: photo.uri });
    const bytes = base64ToBytes(await asBase64(taken.data));
    const sha256 = sha256HexOfBytes(bytes);

    // Se guarda en la carpeta privada de la app con su huella como nombre.
    const path = `fotos/autodiagnostico-${sha256}.jpg`;
    await Filesystem.writeFile({
      path,
      data: bytesToBase64(bytes),
      directory: Directory.Data,
      recursive: true,
    });

    const stored = await Filesystem.readFile({ path, directory: Directory.Data });
    const storedBytes = base64ToBytes(await asBase64(stored.data));
    return {
      path,
      bytes: bytes.length,
      sha256,
      verified: sha256HexOfBytes(storedBytes) === sha256,
    };
  },

  async scheduleTestAlarms(): Promise<AlarmCheck> {
    const permission = await LocalNotifications.requestPermissions();
    if (permission.display !== 'granted') throw new Error('Sin permiso de notificaciones.');

    await LocalNotifications.createChannel({
      id: ALARM_CHANNEL,
      name: 'Alarmas del torneo',
      description: 'Suben las ciegas y otros avisos de la mesa.',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
    });

    const start = Date.now() + FIRST_ALARM_AFTER_SECONDS * 1000;
    const at = [0, 1, 2].map((i) => new Date(start + i * SECONDS_BETWEEN_ALARMS * 1000));
    const result = await LocalNotifications.schedule({
      notifications: at.map((when, i) => ({
        id: 9000 + i,
        title: `Prueba de alarma ${String(i + 1)} de 3`,
        body: 'Si suena con la pantalla apagada, el reloj del torneo va a funcionar.',
        channelId: ALARM_CHANNEL,
        schedule: { at: when, allowWhileIdle: true },
      })),
    });
    const warnings =
      result.warning === undefined
        ? []
        : ['Android no dio permiso de alarmas exactas: pueden sonar tarde.'];
    return { at, warnings };
  },
};

/** En el celular `readFile` devuelve base64; en la web puede devolver un Blob. */
async function asBase64(data: string | Blob): Promise<string> {
  if (typeof data === 'string') return data;
  return bytesToBase64(new Uint8Array(await data.arrayBuffer()));
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
