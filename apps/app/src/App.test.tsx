import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import type { CheckResult } from './self-test';

afterEach(cleanup);

const ok = (name: string): CheckResult => ({ name, ok: true, detail: null });

describe('pantalla inicial', () => {
  it('muestra el nombre y un monto en formato colombiano', () => {
    render(<App runSelfTest={() => new Promise(() => undefined)} />);
    expect(screen.getByRole('heading', { name: 'Cuentas Póker' })).toBeDefined();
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
