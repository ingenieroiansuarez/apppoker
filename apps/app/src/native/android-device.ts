import { Camera } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { sha256HexOfBytes } from '@poker/core';
import type { AlarmCheck, DeviceServices, PhotoCheck } from '../device';
import { base64ToBytes, bytesToBase64 } from '../photos';

/**
 * Canal de las alarmas: lo crea MainActivity.java con el volumen de ALARMA y un sonido propio.
 * No se crea desde aquí porque el plugin solo sabe usar el volumen de notificaciones.
 */
export const ALARM_CHANNEL = 'alarmas_torneo_v1';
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

  async exactAlarmsAllowed(): Promise<boolean> {
    const status = await LocalNotifications.checkExactNotificationSetting();
    return status.exact_alarm === 'granted';
  },

  async allowExactAlarms(): Promise<boolean> {
    const status = await LocalNotifications.changeExactNotificationSetting();
    return status.exact_alarm === 'granted';
  },
};

/** En el celular `readFile` devuelve base64; en la web puede devolver un Blob. */
async function asBase64(data: string | Blob): Promise<string> {
  if (typeof data === 'string') return data;
  return bytesToBase64(new Uint8Array(await data.arrayBuffer()));
}
