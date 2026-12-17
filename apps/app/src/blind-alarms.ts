import type { SessionClock } from '@poker/application';
import { upcomingAlarms, type BlindLevel, type ClockAlarm } from '@poker/core';
import { createContext, useContext } from 'react';
import { groupThousands } from './ui';

/**
 * Alarmas del reloj de ciegas (docs/03, "Reglas formales del reloj"; DT-018). Con la pantalla apagada
 * la app no puede programar la siguiente, así que cada vez que el reloj cambia se reemplazan todas
 * las que faltan. En el celular lo hace `native/android-blind-alarms.ts`; en la web no hay alarmas.
 */
export interface AlarmNotice {
  readonly at: number;
  readonly title: string;
  readonly body: string;
}

export interface BlindAlarms {
  /** Cancela las alarmas del reloj y programa estas. Dice si quedaron exactas. */
  replace(notices: readonly AlarmNotice[]): Promise<{ readonly exact: boolean }>;
  /** Abre la pantalla de Android para permitir alarmas exactas; dice cómo quedó. */
  allowExact(): Promise<boolean>;
  /** Una alarma de prueba en unos segundos, para oírla antes de arrancar (no toca las del reloj). */
  test(): Promise<void>;
}

/** Cuántos segundos espera la alarma de prueba: lo justo para apagar la pantalla y oírla. */
export const TEST_ALARM_SECONDS = 5;

const BlindAlarmsContext = createContext<BlindAlarms | null>(null);

export const BlindAlarmsProvider = BlindAlarmsContext.Provider;

export function useBlindAlarms(): BlindAlarms | null {
  return useContext(BlindAlarmsContext);
}

/** Android deja unas 500 alarmas por app; con esto sobra para una noche larga. */
export const MAX_NOTICES = 120;

/** "200 / 400", con el ante si lo hay. */
export function blindsText(level: BlindLevel): string {
  if (level.isBreak) return 'Descanso';
  const blinds = `${groupThousands(level.smallBlind)} / ${groupThousands(level.bigBlind)}`;
  return level.ante > 0 ? `${blinds} · ante ${groupThousands(level.ante)}` : blinds;
}

/** "Nivel 3" contando solo los niveles de juego, o "Descanso". */
export function levelName(levels: readonly BlindLevel[], index: number): string {
  const level = levels[index];
  if (level === undefined || level.isBreak) return 'Descanso';
  const played = levels.slice(0, index + 1).filter((l) => !l.isBreak).length;
  return `Nivel ${String(played)}`;
}

function minutesText(seconds: number): string {
  if (seconds % 60 !== 0) return `${String(seconds)} segundos`;
  const minutes = seconds / 60;
  return minutes === 1 ? '1 minuto' : `${String(minutes)} minutos`;
}

/** Qué anuncia el aviso previo: lo que pasa en la alarma que le sigue. */
function warningBody(clock: SessionClock, event: ClockAlarm | undefined): string {
  if (event === undefined || event.kind === 'finished') return 'Se acaba el último nivel.';
  const level = clock.levels[event.levelIndex];
  if (level === undefined || level.isBreak) {
    return `Viene el descanso de ${String(level?.minutes ?? 0)} minutos.`;
  }
  return `Siguen las ciegas ${blindsText(level)}.`;
}

function notice(
  clock: SessionClock,
  alarm: ClockAlarm,
  following: ClockAlarm | undefined,
): AlarmNotice {
  const level = clock.levels[alarm.levelIndex];
  if (level === undefined) throw new Error(`Nivel ${String(alarm.levelIndex)} no existe`);
  const next = `${levelName(clock.levels, alarm.levelIndex)}: ${blindsText(level)}`;
  switch (alarm.kind) {
    case 'warning':
      return {
        at: alarm.at,
        title: `Falta ${minutesText(clock.warningSeconds)}`,
        body: warningBody(clock, following),
      };
    case 'level_up':
      return { at: alarm.at, title: `Suben las ciegas: ${blindsText(level)}`, body: next };
    case 'break_start':
      return {
        at: alarm.at,
        title: 'Descanso',
        body: `${String(level.minutes)} minutos de descanso.`,
      };
    case 'break_end':
      return { at: alarm.at, title: `Se acabó el descanso: ${blindsText(level)}`, body: next };
    case 'finished':
      return {
        at: alarm.at,
        title: 'Terminó el último nivel',
        body: 'El reloj se queda en el último nivel.',
      };
  }
}

/** Las alarmas que faltan, con su texto. Vacío si el reloj no corre. */
export function clockNotices(clock: SessionClock, now: number): AlarmNotice[] {
  const alarms = upcomingAlarms(clock, now, clock.warningSeconds * 1000);
  return alarms
    .slice(0, MAX_NOTICES)
    .map((alarm, index) => notice(clock, alarm, alarms[index + 1]));
}
