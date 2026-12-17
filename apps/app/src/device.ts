/**
 * Lo nativo que usa el autodiagnóstico. En el celular lo implementa `native/android-device.ts`; en la
 * web no hay cámara ni alarmas, y la pantalla lo dice.
 */
export interface PhotoCheck {
  /** Dónde quedó guardada la foto, dentro de la carpeta privada de la app. */
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  /** La foto se volvió a leer del disco y su SHA-256 coincide. */
  readonly verified: boolean;
}

export interface AlarmCheck {
  /** Cuándo va a sonar cada una de las tres notificaciones. */
  readonly at: readonly Date[];
  /** Avisos del sistema (por ejemplo, si Android no dio permiso de alarmas exactas). */
  readonly warnings: readonly string[];
}

export interface DeviceServices {
  /** Toma una foto, la guarda y devuelve su SHA-256. */
  takeAndStorePhoto(): Promise<PhotoCheck>;
  /** Pide permisos y programa tres notificaciones seguidas, con sonido. */
  scheduleTestAlarms(): Promise<AlarmCheck>;
  /** Si Android deja a la app usar alarmas exactas ("Alarmas y recordatorios"). */
  exactAlarmsAllowed(): Promise<boolean>;
  /** Abre la pantalla de Android para dar ese permiso y dice cómo quedó. */
  allowExactAlarms(): Promise<boolean>;
}
