import type { SessionClock } from '@poker/application';
import { describe, expect, it } from 'vitest';
import { blindsText, clockNotices, levelName } from './blind-alarms';

const MINUTE = 60_000;
const level = (small: number, minutes = 15) => ({
  smallBlind: small,
  bigBlind: small * 2,
  ante: 0,
  minutes,
  isBreak: false,
});
const pause = { smallBlind: 0, bigBlind: 0, ante: 0, minutes: 10, isBreak: true };

const clock = (overrides: Partial<SessionClock> = {}): SessionClock => ({
  sessionId: 's1',
  levels: [level(100), pause, level(200)],
  status: 'running',
  anchorLevel: 0,
  anchorStartedAt: 0,
  pausedAt: null,
  warningSeconds: 60,
  updatedAt: 0,
  ...overrides,
});

describe('textos del reloj', () => {
  it('las ciegas con miles y el ante solo si hay', () => {
    expect(blindsText(level(1_000))).toBe('1.000 / 2.000');
    expect(blindsText({ ...level(100), ante: 25 })).toBe('100 / 200 · ante 25');
    expect(blindsText(pause)).toBe('Descanso');
  });

  it('los niveles se cuentan sin los descansos', () => {
    const levels = [level(100), pause, level(200)];
    expect(levels.map((_, i) => levelName(levels, i))).toEqual(['Nivel 1', 'Descanso', 'Nivel 2']);
  });
});

describe('alarmas del reloj', () => {
  it('cada cambio con su aviso previo, y lo que anuncia', () => {
    const notices = clockNotices(clock(), 0);
    expect(notices.map((n) => [n.at / MINUTE, n.title, n.body])).toEqual([
      [14, 'Falta 1 minuto', 'Viene el descanso de 10 minutos.'],
      [15, 'Descanso', '10 minutos de descanso.'],
      [24, 'Falta 1 minuto', 'Siguen las ciegas 200 / 400.'],
      [25, 'Se acabó el descanso: 200 / 400', 'Nivel 2: 200 / 400'],
      [39, 'Falta 1 minuto', 'Se acaba el último nivel.'],
      [40, 'Terminó el último nivel', 'El reloj se queda en el último nivel.'],
    ]);
  });

  it('sin aviso previo, solo los cambios; y las ciegas que suben', () => {
    const notices = clockNotices(clock({ levels: [level(100), level(200)], warningSeconds: 0 }), 0);
    expect(notices.map((n) => n.title)).toEqual([
      'Suben las ciegas: 200 / 400',
      'Terminó el último nivel',
    ]);
  });

  it('un aviso que no es de minutos exactos dice los segundos', () => {
    const [first] = clockNotices(clock({ warningSeconds: 30 }), 0);
    expect(first?.title).toBe('Falta 30 segundos');
    expect(clockNotices(clock({ warningSeconds: 120 }), 0)[0]?.title).toBe('Falta 2 minutos');
  });

  it('pausado o sin arrancar no hay alarmas', () => {
    expect(clockNotices(clock({ status: 'paused', pausedAt: 0 }), 0)).toEqual([]);
    expect(clockNotices(clock({ status: 'idle' }), 0)).toEqual([]);
  });
});
