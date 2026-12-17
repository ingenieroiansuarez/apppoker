import type { CapacitorConfig } from '@capacitor/cli';

// La configuración nativa de la app. El id no cambia nunca: Android lo usa para
// saber que una versión nueva del APK actualiza la anterior (y conserva la base).
const config: CapacitorConfig = {
  appId: 'co.cuentaspoker.app',
  appName: 'Cuentas Póker',
  webDir: 'dist',
  android: {
    // Sin tráfico en claro: la app no habla con ningún servidor.
    allowMixedContent: false,
  },
  plugins: {
    CapacitorSQLite: {
      androidIsEncryption: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_notify',
      iconColor: '#047857',
    },
  },
};

export default config;
