import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DiagnosticsScreen as App } from './diagnostics-screen';
import type { DeviceServices } from '../device';
import type { CheckResult } from '../self-test';

afterEach(cleanup);

const ok = (name: string): CheckResult => ({ name, ok: true, detail: null });

describe('pantalla inicial', () => {
  it('muestra un monto en formato colombiano', () => {
    render(<App runSelfTest={() => new Promise(() => undefined)} />);
    expect(screen.getByText(/\$1\.250\.000/)).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('Revisando la base de datos…');
  });

  it('cuando todo pasa, lo dice', async () => {
    render(<App runSelfTest={() => Promise.resolve([ok('uno'), ok('dos')])} />);
    expect((await screen.findByText(/Todo bien/)).textContent).toBe(
      'Todo bien: 2 de 2 chequeos pasaron.',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('cuando algo falla, muestra cuál y por qué', async () => {
    const results = [ok('uno'), { name: 'dos', ok: false, detail: 'se rompió' }];
    render(<App runSelfTest={() => Promise.resolve(results)} />);
    expect((await screen.findByText(/Fallaron/)).textContent).toBe('Fallaron 1 de 2 chequeos.');
    expect(screen.getByText('se rompió')).toBeDefined();
  });

  it('si no se puede ni abrir la base, avisa', async () => {
    render(<App runSelfTest={() => Promise.reject(new Error('sin wasm'))} />);
    expect((await screen.findByRole('alert')).textContent).toContain('sin wasm');
  });
});

describe('foto y alarmas', () => {
  const pending = () => new Promise<never>(() => undefined);
  const device = (overrides: Partial<DeviceServices> = {}): DeviceServices => ({
    takeAndStorePhoto: () =>
      Promise.resolve({
        path: 'fotos/x.jpg',
        bytes: 204_800,
        sha256: 'ab'.repeat(32),
        verified: true,
      }),
    scheduleTestAlarms: () =>
      Promise.resolve({
        at: [new Date('2026-12-17T01:00:30Z'), new Date('2026-12-17T01:00:40Z')],
        warnings: [],
      }),
    exactAlarmsAllowed: () => Promise.resolve(true),
    allowExactAlarms: () => Promise.resolve(true),
    ...overrides,
  });

  it('en la web dice que es solo en el celular', () => {
    render(<App runSelfTest={pending} />);
    expect(screen.getAllByText('Solo en el celular.')).toHaveLength(2);
  });

  it('toma la foto y muestra su SHA-256 verificada', async () => {
    render(<App runSelfTest={pending} device={device()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tomar foto de prueba' }));
    expect(await screen.findByText('✅ Foto guardada y verificada.')).toBeDefined();
    expect(screen.getByText(`SHA-256: ${'ab'.repeat(32)}`)).toBeDefined();
    expect(screen.getByText('fotos/x.jpg · 200 KB')).toBeDefined();
  });

  it('avisa si la foto guardada no coincide', async () => {
    const photo = { path: 'p', bytes: 1, sha256: 'cd', verified: false };
    render(
      <App
        runSelfTest={pending}
        device={device({ takeAndStorePhoto: () => Promise.resolve(photo) })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tomar foto de prueba' }));
    expect(await screen.findByText(/no coincide/)).toBeDefined();
  });

  it('programa las alarmas y muestra la hora de Bogotá y los avisos', async () => {
    const alarms = {
      at: [new Date('2026-12-17T01:00:30Z')],
      warnings: ['pueden sonar tarde'],
    };
    render(
      <App
        runSelfTest={pending}
        device={device({ scheduleTestAlarms: () => Promise.resolve(alarms) })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Programar 3 alarmas' }));
    // 01:00:30 UTC son las 8:00:30 p. m. del día anterior en Bogotá.
    expect((await screen.findByText(/Programadas/)).textContent).toMatch(/8:00:30/);
    expect(screen.getByText(/pueden sonar tarde/)).toBeDefined();
  });

  it('mientras trabaja desactiva el botón, y si falla muestra el error', async () => {
    let fail: (error: Error) => void = () => undefined;
    const photo = () =>
      new Promise<never>((_, reject) => {
        fail = reject;
      });
    render(<App runSelfTest={pending} device={device({ takeAndStorePhoto: photo })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tomar foto de prueba' }));
    const button = screen.getByRole('button', { name: 'Un momento…' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fail(new Error('Sin permiso de cámara.'));
    expect((await screen.findByRole('alert')).textContent).toBe('Sin permiso de cámara.');
  });

  it('si Android no deja alarmas exactas, lo dice y ofrece permitirlas', async () => {
    let asked = 0;
    render(
      <App
        runSelfTest={pending}
        device={device({
          exactAlarmsAllowed: () => Promise.resolve(false),
          allowExactAlarms: () => {
            asked += 1;
            return Promise.resolve(true);
          },
        })}
      />,
    );
    expect(await screen.findByText(/todavía no deja/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Permitir alarmas a tiempo' }));
    expect(await screen.findByText(/sonar las alarmas a tiempo/)).toBeDefined();
    expect(asked).toBe(1);
  });
});
