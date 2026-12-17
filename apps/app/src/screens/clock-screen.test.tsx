import { createSimpleCashGame, type Dependencies } from '@poker/application';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BlindAlarmsProvider, type AlarmNotice, type BlindAlarms } from '../blind-alarms';
import { DepsProvider, PhotosProvider } from '../deps-context';
import { testDeps, testPhotos } from '../testing/test-deps';
import { defaultDraft, formatRemaining, proposeLevels } from './clock-screen';
import { SessionScreen } from './session-screen';

afterEach(cleanup);

describe('cuentas del reloj', () => {
  it('el tiempo que queda, redondeado hacia arriba', () => {
    expect(formatRemaining(15 * 60_000)).toBe('15:00');
    expect(formatRemaining(61_001)).toBe('1:02');
    expect(formatRemaining(0)).toBe('0:00');
    expect(formatRemaining(-5)).toBe('0:00');
    expect(formatRemaining(3_725_000)).toBe('1:02:05');
  });

  it('la propuesta arranca con 100 ciegas grandes por jugador', () => {
    const draft = defaultDraft(10_000);
    expect(draft).toMatchObject({ startingSmallBlind: 50, minutesPerLevel: 15, breakEvery: 6 });
    const levels = proposeLevels(draft);
    expect(levels?.[0]).toMatchObject({ smallBlind: 50, bigBlind: 100, minutes: 15 });
    expect(levels?.filter((l) => l.isBreak)).toHaveLength(1);
    expect(defaultDraft(50).startingSmallBlind).toBe(1);
  });

  it('sin un dato o con uno imposible no propone nada', () => {
    expect(proposeLevels({ ...defaultDraft(10_000), levels: null })).toBeNull();
    expect(proposeLevels({ ...defaultDraft(10_000), levels: 99 })).toBeNull();
  });
});

function fakeAlarms(exact = true): BlindAlarms & {
  readonly calls: AlarmNotice[][];
  readonly asked: () => number;
  readonly tested: () => number;
} {
  const calls: AlarmNotice[][] = [];
  let asked = 0;
  let tested = 0;
  return {
    calls,
    asked: () => asked,
    replace: (notices) => {
      calls.push([...notices]);
      return Promise.resolve({ exact });
    },
    allowExact: () => {
      asked += 1;
      return Promise.resolve(true);
    },
    test: () => {
      tested += 1;
      return Promise.resolve();
    },
    tested: () => tested,
  };
}

async function openSimpleTable(alarms: BlindAlarms | null): Promise<Dependencies> {
  const deps = await testDeps();
  const session = await createSimpleCashGame(deps, {
    houseFee: 0,
    buyIn: { amount: 100_000, chips: 10_000 },
    rebuy: null,
    playerCount: 4,
  });
  if (!session.ok) throw new Error('mesa');
  render(
    <DepsProvider value={deps}>
      <PhotosProvider value={testPhotos()}>
        <BlindAlarmsProvider value={alarms}>
          <SessionScreen sessionId={session.value.id} onBack={() => undefined} />
        </BlindAlarmsProvider>
      </PhotosProvider>
    </DepsProvider>,
  );
  return deps;
}

const click = async (name: string | RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name }));
};

describe('el reloj de ciegas en la mesa sencilla', () => {
  it('se pone, arranca con sus alarmas, se pausa y se ve en la mesa', async () => {
    const alarms = fakeAlarms();
    await openSimpleTable(alarms);
    await click('Poner el reloj de ciegas');
    expect(await screen.findByText('Niveles (13)')).toBeDefined();
    expect(screen.getByLabelText<HTMLInputElement>('Nivel 1, ciega pequeña').value).toBe('50');

    await click('Guardar el reloj');
    await click('Arrancar el reloj');
    expect(await screen.findByText(/alarmas listas/)).toBeDefined();
    const started = alarms.calls.at(-1) ?? [];
    expect(started[0]?.title).toBe('Falta 1 minuto');
    expect(started.at(-1)?.title).toBe('Terminó el último nivel');
    expect(screen.getByRole('timer').textContent).toMatch(/^1[45]:\d\d$/);

    await click('Pausar');
    expect(await screen.findByRole('button', { name: 'Seguir' })).toBeDefined();
    expect(alarms.calls.at(-1)).toEqual([]);

    await click('Siguiente nivel →');
    expect(await screen.findByText('100 / 200')).toBeDefined();

    await click('← Mesa');
    expect(
      await screen.findByRole('button', { name: /^Reloj de ciegas: Nivel 2, 100 \/ 200/ }),
    ).toBeDefined();

    // Desde la mesa se sigue y se pausa sin entrar al reloj, y las alarmas lo siguen.
    await click('Seguir con el reloj');
    expect(await screen.findByRole('button', { name: 'Pausar el reloj' })).toBeDefined();
    expect(alarms.calls.at(-1)?.length).toBeGreaterThan(0);
    await click('Pausar el reloj');
    expect(await screen.findByRole('button', { name: 'Seguir con el reloj' })).toBeDefined();
    expect(alarms.calls.at(-1)).toEqual([]);
  });

  it('la alarma se puede probar antes de la noche', async () => {
    const alarms = fakeAlarms();
    await openSimpleTable(alarms);
    await click('Poner el reloj de ciegas');
    await click('Guardar el reloj');
    expect(await screen.findByText(/Suena 1 min antes de cada cambio/)).toBeDefined();
    await click('Probar la alarma');
    expect(await screen.findByText(/Suena en 5 segundos/)).toBeDefined();
    expect(alarms.tested()).toBe(1);
  });

  it('se editan los niveles y se avisa si uno no cuadra', async () => {
    await openSimpleTable(fakeAlarms());
    await click('Poner el reloj de ciegas');
    fireEvent.change(await screen.findByLabelText('Niveles'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Descanso cada'), { target: { value: '0' } });
    expect(await screen.findByText('Niveles (2)')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Nivel 2, ciega grande'), { target: { value: '10' } });
    await click('Guardar el reloj');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Revisa la fila 2/);

    fireEvent.change(screen.getByLabelText('Nivel 2, ciega grande'), { target: { value: '500' } });
    await click('Descanso');
    expect(await screen.findByText('Niveles (3)')).toBeDefined();
    await click('Quitar Nivel 1');
    await click('Guardar el reloj');
    expect(await screen.findByRole('button', { name: 'Arrancar el reloj' })).toBeDefined();
    expect(screen.getByText('100 / 500')).toBeDefined();
  });

  it('cambiar las ciegas avisa que vuelve a empezar, y se puede cancelar', async () => {
    await openSimpleTable(fakeAlarms());
    await click('Poner el reloj de ciegas');
    await click('Guardar el reloj');
    await click('Arrancar el reloj');
    await click('Cambiar las ciegas');
    expect(await screen.findByText(/vuelve a empezar desde el primer nivel/)).toBeDefined();
    await click('Cancelar');
    expect(await screen.findByRole('button', { name: 'Pausar' })).toBeDefined();
  });

  it('sin alarmas exactas lo dice y ofrece permitirlas', async () => {
    const alarms = fakeAlarms(false);
    await openSimpleTable(alarms);
    await click('Poner el reloj de ciegas');
    await click('Guardar el reloj');
    await click('Arrancar el reloj');
    expect(await screen.findByText(/pueden sonar tarde/)).toBeDefined();
    await click('Permitir alarmas a tiempo');
    expect(alarms.asked()).toBe(1);
  });

  it('en el navegador dice que las alarmas suenan en el celular', async () => {
    await openSimpleTable(null);
    await click('Poner el reloj de ciegas');
    await click('Guardar el reloj');
    await click('Arrancar el reloj');
    expect(await screen.findByText(/En el navegador no suenan alarmas/)).toBeDefined();
  });
});
