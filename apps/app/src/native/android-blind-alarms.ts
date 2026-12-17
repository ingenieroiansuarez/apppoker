import { LocalNotifications } from '@capacitor/local-notifications';
import type { BlindAlarms } from '../blind-alarms';
import { MAX_NOTICES } from '../blind-alarms';
import { ALARM_CHANNEL } from './android-device';

/** Ids reservados para las alarmas del reloj (las de prueba usan 9000+). */
const FIRST_ID = 7000;
const ALL_IDS = Array.from({ length: MAX_NOTICES }, (_, i) => ({ id: FIRST_ID + i }));

/** Las alarmas del reloj de ciegas en el celular: notificaciones locales con el canal de alarma. */
export const androidBlindAlarms: BlindAlarms = {
  async replace(notices) {
    await LocalNotifications.cancel({ notifications: ALL_IDS });
    if (notices.length === 0) return { exact: true };

    const permission = await LocalNotifications.requestPermissions();
    if (permission.display !== 'granted')
      throw new Error('Android no dio permiso de notificaciones.');
    // Sin el permiso de alarmas exactas se programan igual (pueden llegar tarde) y la pantalla lo dice;
    // así Android no abre su pantalla de Ajustes en plena mesa.
    const exact =
      (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
    await LocalNotifications.schedule({
      notifications: notices.map((notice, index) => ({
        id: FIRST_ID + index,
        title: notice.title,
        body: notice.body,
        channelId: ALARM_CHANNEL,
        isExactNotification: exact,
        schedule: { at: new Date(notice.at), allowWhileIdle: true },
      })),
    });
    return { exact };
  },

  async allowExact() {
    return (await LocalNotifications.changeExactNotificationSetting()).exact_alarm === 'granted';
  },
};
