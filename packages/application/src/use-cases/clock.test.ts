import { generateBlindStructure, viewClock } from '@poker/core';
import { describe, expect, it } from 'vitest';
import { createTestDependencies, expectErr, playCase1Night, unwrap } from '../testing';
import { configureClock, getClock, MAX_WARNING_SECONDS, runClock, type ClockAction } from './clock';
import { createSimpleCashGame } from './sessions';

const MINUTE = 60_000;
const levels = generateBlindStructure({
  startingSmallBlind: 100,
  levels: 3,
  minutesPerLevel: 15,
  breakEvery: 0,
  breakMinutes: 0,
});

type Deps = ReturnType<typeof createTestDependencies>;

async function table(deps: Deps) {
  return unwrap(
    await createSimpleCashGame(deps, {
      houseFee: 100_000,
      buyIn: { amount: 100_000, chips: 10_000 },
      rebuy: null,
      playerCount: 4,
    }),
  );
}

const act = (deps: Deps, sessionId: string, action: ClockAction) =>
  runClock(deps, { sessionId, action });

describe('reloj de ciegas de la partida (docs/03, "Reglas formales del reloj")', () => {
  it('se configura sin arrancar, también en la mesa sencilla', async () => {
    const deps = createTestDependencies();
    const session = await table(deps);
    expect(await getClock(deps, session.id)).toBeNull();
    const clock = unwrap(
      await configureClock(deps, { sessionId: session.id, levels, warningSeconds: 60 }),
    );
    expect(clock).toMatchObject({ status: 'idle', anchorLevel: 0, warningSeconds: 60 });
    expect(await getClock(deps, session.id)).toEqual(clock);
  });

  it('las ciegas suben solas y cada acción queda en la auditoría', async () => {
    const deps = createTestDependencies();
    const session = await table(deps);
    unwrap(await configureClock(deps, { sessionId: session.id, levels, warningSeconds: 60 }));
    unwrap(await act(deps, session.id, { kind: 'start' }));
    deps.clock.advance(16 * MINUTE);
    const clock = unwrap(await act(deps, session.id, { kind: 'pause' }));
    const view = viewClock(clock, deps.clock.now());
    expect(view).toMatchObject({ status: 'paused', levelIndex: 1, remainingMs: 14 * MINUTE });

    deps.clock.advance(3 * MINUTE);
    const resumed = unwrap(await act(deps, session.id, { kind: 'resume' }));
    expect(viewClock(resumed, deps.clock.now()).remainingMs).toBe(14 * MINUTE);

    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.map((entry) => entry.action).filter((a) => a.startsWith('clock.'))).toEqual([
      'clock.configure',
      'clock.start',
      'clock.pause',
      'clock.resume',
    ]);
  });

  it('salta, vuelve y ajusta el tiempo', async () => {
    const deps = createTestDependencies();
    const session = await table(deps);
    unwrap(await configureClock(deps, { sessionId: session.id, levels, warningSeconds: 0 }));
    unwrap(await act(deps, session.id, { kind: 'start' }));
    let clock = unwrap(await act(deps, session.id, { kind: 'skip' }));
    expect(viewClock(clock, deps.clock.now()).levelIndex).toBe(1);
    clock = unwrap(await act(deps, session.id, { kind: 'previous' }));
    expect(viewClock(clock, deps.clock.now()).levelIndex).toBe(0);
    clock = unwrap(await act(deps, session.id, { kind: 'adjust', deltaMs: -5 * MINUTE }));
    expect(viewClock(clock, deps.clock.now()).remainingMs).toBe(10 * MINUTE);
  });

  it('configurar de nuevo deja el reloj sin arrancar', async () => {
    const deps = createTestDependencies();
    const session = await table(deps);
    unwrap(await configureClock(deps, { sessionId: session.id, levels, warningSeconds: 0 }));
    unwrap(await act(deps, session.id, { kind: 'start' }));
    const again = unwrap(
      await configureClock(deps, {
        sessionId: session.id,
        levels: levels.slice(0, 2),
        warningSeconds: 30,
      }),
    );
    expect(again).toMatchObject({ status: 'idle', pausedAt: null, warningSeconds: 30 });
    expect(again.levels).toHaveLength(2);
  });

  it('rechaza lo que no cuadra', async () => {
    const deps = createTestDependencies();
    const session = await table(deps);
    const base = { sessionId: session.id, levels };
    expectErr(await configureClock(deps, { ...base, warningSeconds: -1 }), 'INVALID_INPUT');
    expectErr(
      await configureClock(deps, { ...base, warningSeconds: MAX_WARNING_SECONDS + 1 }),
      'INVALID_INPUT',
    );
    expectErr(
      await configureClock(deps, { ...base, levels: [], warningSeconds: 0 }),
      'INVALID_BLIND_STRUCTURE',
    );
    expectErr(await act(deps, session.id, { kind: 'start' }), 'NOT_FOUND');
    expectErr(
      await configureClock(deps, { ...base, sessionId: 'nada', warningSeconds: 0 }),
      'NOT_FOUND',
    );

    unwrap(await configureClock(deps, { ...base, warningSeconds: 0 }));
    expectErr(await act(deps, session.id, { kind: 'pause' }), 'CLOCK_NOT_RUNNING');
    expectErr(await act(deps, session.id, { kind: 'adjust', deltaMs: 0.5 }), 'INVALID_INPUT');
  });

  it('en una partida cerrada el reloj ya no cambia', async () => {
    const deps = createTestDependencies();
    const night = await playCase1Night(deps);
    expectErr(
      await configureClock(deps, { sessionId: night.closed.id, levels, warningSeconds: 0 }),
      'SESSION_NOT_OPEN',
    );
  });
});
