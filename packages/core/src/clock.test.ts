import { describe, expect, it } from 'vitest';
import {
  adjustTime,
  createClock,
  pauseClock,
  previousLevel,
  resumeClock,
  skipLevel,
  startClock,
  upcomingAlarms,
  validateLevels,
  viewClock,
  type BlindLevel,
  type ClockState,
} from './clock';

const MIN = 60_000;
const T0 = 1_700_000_000_000;

const level = (smallBlind: number, minutes = 15): BlindLevel => ({
  smallBlind,
  bigBlind: smallBlind * 2,
  ante: 0,
  minutes,
  isBreak: false,
});
const pause = (minutes: number): BlindLevel => ({
  smallBlind: 0,
  bigBlind: 0,
  ante: 0,
  minutes,
  isBreak: true,
});

const LEVELS = [level(100), level(200), pause(10), level(300)];

function must<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(`se esperaba ok: ${JSON.stringify(result.error)}`);
  return result.value;
}

const started = (): ClockState => must(startClock(must(createClock(LEVELS)), T0));

describe('estructura de niveles', () => {
  it('acepta niveles con descansos', () => {
    expect(validateLevels(LEVELS).ok).toBe(true);
  });

  it.each([
    ['sin niveles', []],
    ['solo descansos', [pause(10)]],
    ['minutos en 0', [level(100, 0)]],
    ['ciega grande menor que la pequeña', [{ ...level(100), bigBlind: 50 }]],
    ['ciega pequeña en 0', [{ ...level(100), smallBlind: 0 }]],
    ['decimales', [{ ...level(100), ante: 0.5 }]],
  ])('rechaza %s', (_label, levels) => {
    expect(createClock(levels)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_BLIND_STRUCTURE' },
    });
  });
});

describe('Casos de prueba del reloj (docs/03)', () => {
  it('sin iniciar muestra el primer nivel completo', () => {
    const view = viewClock(must(createClock(LEVELS)), T0);
    expect(view).toMatchObject({ status: 'idle', levelIndex: 0, remainingMs: 15 * MIN });
  });

  it('avance de nivel exacto al llegar a 0', () => {
    const clock = started();
    expect(viewClock(clock, T0 + 15 * MIN - 1)).toMatchObject({ levelIndex: 0, remainingMs: 1 });
    expect(viewClock(clock, T0 + 15 * MIN)).toMatchObject({
      levelIndex: 1,
      remainingMs: 15 * MIN,
    });
  });

  it('una pausa de 3 minutos no consume tiempo del nivel', () => {
    const paused = must(pauseClock(started(), T0 + 5 * MIN));
    expect(viewClock(paused, T0 + 8 * MIN).remainingMs).toBe(10 * MIN);
    const resumed = must(resumeClock(paused, T0 + 8 * MIN));
    expect(viewClock(resumed, T0 + 8 * MIN)).toMatchObject({
      status: 'running',
      levelIndex: 0,
      remainingMs: 10 * MIN,
    });
    expect(viewClock(resumed, T0 + 18 * MIN).levelIndex).toBe(1);
  });

  it('saltar nivel reinicia el tiempo', () => {
    const skipped = must(skipLevel(started(), T0 + 5 * MIN));
    expect(viewClock(skipped, T0 + 5 * MIN)).toMatchObject({
      levelIndex: 1,
      remainingMs: 15 * MIN,
    });
  });

  it('el último nivel se queda en el último, en 0 y terminado', () => {
    const view = viewClock(started(), T0 + 999 * MIN);
    expect(view).toMatchObject({ levelIndex: 3, remainingMs: 0, finished: true, nextLevel: null });
  });
});

describe('reglas formales del reloj (docs/03 v2)', () => {
  it('tres niveles seguidos se derivan solos, incluido el descanso', () => {
    const clock = started();
    expect(viewClock(clock, T0 + 31 * MIN)).toMatchObject({ levelIndex: 2, remainingMs: 9 * MIN });
    expect(viewClock(clock, T0 + 31 * MIN).level.isBreak).toBe(true);
    expect(viewClock(clock, T0 + 40 * MIN)).toMatchObject({ levelIndex: 3, remainingMs: 15 * MIN });
  });

  it('saltar en el último nivel lo da por terminado', () => {
    const atLast = viewClock(must(skipLevel(started(), T0 + 41 * MIN)), T0 + 41 * MIN);
    expect(atLast).toMatchObject({ levelIndex: 3, finished: true });
  });

  it('volver pasa al anterior con su tiempo completo; en el primero lo reinicia', () => {
    const back = must(previousLevel(started(), T0 + 20 * MIN));
    expect(viewClock(back, T0 + 20 * MIN)).toMatchObject({ levelIndex: 0, remainingMs: 15 * MIN });
    const restart = must(previousLevel(started(), T0 + 5 * MIN));
    expect(viewClock(restart, T0 + 5 * MIN)).toMatchObject({
      levelIndex: 0,
      remainingMs: 15 * MIN,
    });
  });

  it('ajustar +60 s suma al restante sin pasarse de la duración', () => {
    const plus = must(adjustTime(started(), T0 + 5 * MIN, 60_000));
    expect(viewClock(plus, T0 + 5 * MIN).remainingMs).toBe(11 * MIN);
    const capped = must(adjustTime(started(), T0 + 1 * MIN, 5 * MIN));
    expect(viewClock(capped, T0 + 1 * MIN).remainingMs).toBe(15 * MIN);
  });

  it('ajustar −600 s se limita a 0 y el nivel avanza', () => {
    const minus = must(adjustTime(started(), T0 + 10 * MIN, -600_000));
    expect(viewClock(minus, T0 + 10 * MIN)).toMatchObject({ levelIndex: 1, remainingMs: 15 * MIN });
  });

  it('pausar dentro de un descanso y reanudar conserva el restante', () => {
    const paused = must(pauseClock(started(), T0 + 33 * MIN));
    const resumed = must(resumeClock(paused, T0 + 50 * MIN));
    expect(viewClock(resumed, T0 + 50 * MIN)).toMatchObject({
      levelIndex: 2,
      remainingMs: 7 * MIN,
    });
  });

  it('las acciones en pausa mantienen el reloj pausado', () => {
    const paused = must(pauseClock(started(), T0 + 5 * MIN));
    const skipped = must(skipLevel(paused, T0 + 6 * MIN));
    expect(viewClock(skipped, T0 + 60 * MIN)).toMatchObject({
      status: 'paused',
      levelIndex: 1,
      remainingMs: 15 * MIN,
    });
  });

  it('una hora anterior al inicio no da tiempo negativo', () => {
    expect(viewClock(started(), T0 - MIN).remainingMs).toBe(15 * MIN);
  });

  it('rechaza acciones que no aplican al estado', () => {
    const idle = must(createClock(LEVELS));
    expect(startClock(started(), T0)).toMatchObject({ error: { code: 'CLOCK_ALREADY_STARTED' } });
    expect(pauseClock(idle, T0)).toMatchObject({ error: { code: 'CLOCK_NOT_RUNNING' } });
    expect(resumeClock(started(), T0)).toMatchObject({ error: { code: 'CLOCK_NOT_PAUSED' } });
    for (const result of [skipLevel(idle, T0), previousLevel(idle, T0), adjustTime(idle, T0, 1)]) {
      expect(result).toMatchObject({ ok: false, error: { code: 'CLOCK_NOT_STARTED' } });
    }
  });
});

describe('upcomingAlarms', () => {
  it('programa todas las alarmas restantes con aviso previo', () => {
    expect(upcomingAlarms(started(), T0, MIN)).toEqual([
      { at: T0 + 14 * MIN, kind: 'warning', levelIndex: 1 },
      { at: T0 + 15 * MIN, kind: 'level_up', levelIndex: 1 },
      { at: T0 + 29 * MIN, kind: 'warning', levelIndex: 2 },
      { at: T0 + 30 * MIN, kind: 'break_start', levelIndex: 2 },
      { at: T0 + 39 * MIN, kind: 'warning', levelIndex: 3 },
      { at: T0 + 40 * MIN, kind: 'break_end', levelIndex: 3 },
      { at: T0 + 54 * MIN, kind: 'warning', levelIndex: 3 },
      { at: T0 + 55 * MIN, kind: 'finished', levelIndex: 3 },
    ]);
  });

  it('sin aviso previo, y omite avisos que ya pasaron', () => {
    const alarms = upcomingAlarms(started(), T0 + 14 * MIN + 30_000, MIN);
    expect(alarms[0]).toEqual({ at: T0 + 15 * MIN, kind: 'level_up', levelIndex: 1 });
    expect(upcomingAlarms(started(), T0, 0).some((alarm) => alarm.kind === 'warning')).toBe(false);
  });

  it('no hay alarmas si el reloj no corre o ya terminó', () => {
    expect(upcomingAlarms(must(createClock(LEVELS)), T0, MIN)).toEqual([]);
    expect(upcomingAlarms(must(pauseClock(started(), T0)), T0, MIN)).toEqual([]);
    expect(upcomingAlarms(started(), T0 + 999 * MIN, MIN)).toEqual([]);
  });
});
