import { createPlayer, getSettings, setBankerPin, type Dependencies } from '@poker/application';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, AUTO_LOCK_MS, CrashScreen } from './App';
import { testDeps, testPhotos } from './testing/test-deps';

afterEach(cleanup);

const pending = () => new Promise<never>(() => undefined);

function typePin(pin: string): void {
  for (const digit of pin) fireEvent.click(screen.getByRole('button', { name: digit }));
}

async function renderApp(deps?: Dependencies): Promise<Dependencies> {
  const ready = deps ?? (await testDeps());
  render(<App deps={ready} photos={testPhotos()} runSelfTest={pending} />);
  return ready;
}

describe('la puerta de la app', () => {
  it('la primera vez pide crear el PIN dos veces y abre la app', async () => {
    const deps = await renderApp();
    await screen.findByText('Crea tu PIN de banquero');
    typePin('2580');
    await screen.findByText('Escríbelo otra vez');
    typePin('2580');
    expect(await screen.findByRole('navigation', { name: 'Secciones' })).toBeDefined();
    expect((await getSettings(deps)).banker.pin).not.toBeNull();
  });

  it('si la confirmación no coincide, vuelve a empezar', async () => {
    await renderApp();
    await screen.findByText('Crea tu PIN de banquero');
    typePin('2580');
    await screen.findByText('Escríbelo otra vez');
    typePin('1111');
    expect((await screen.findByRole('alert')).textContent).toBe('No coinciden. Empieza otra vez.');
    expect(screen.getByText('Crea tu PIN de banquero')).toBeDefined();
  });

  it('con PIN arranca bloqueada; el PIN malo no abre y el bueno sí', async () => {
    const deps = await testDeps();
    await setBankerPin(deps, { newPin: '2580', currentPin: null });
    await renderApp(deps);
    await screen.findByText('Escribe tu PIN de banquero');
    typePin('1234');
    expect((await screen.findByText(/PIN incorrecto/)).textContent).toContain('PIN incorrecto');
    expect(screen.queryByRole('navigation')).toBeNull();
    typePin('2580');
    expect(await screen.findByRole('navigation', { name: 'Secciones' })).toBeDefined();
  });

  it('el botón Borrar quita el último dígito', async () => {
    await renderApp();
    await screen.findByText('Crea tu PIN de banquero');
    typePin('25');
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('2 de 4 dígitos');
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('1 de 4 dígitos');
  });
});

async function openApp(): Promise<Dependencies> {
  const deps = await testDeps();
  await setBankerPin(deps, { newPin: '2580', currentPin: null });
  await renderApp(deps);
  await screen.findByText('Escribe tu PIN de banquero');
  typePin('2580');
  await screen.findByRole('navigation', { name: 'Secciones' });
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  return deps;
}

describe('ajustes', () => {
  it('muestra los valores por defecto: $100.000 de cuota y 10.000 fichas por $100.000', async () => {
    await openApp();
    const fee = await screen.findByLabelText<HTMLInputElement>('Cuota de la casa por noche');
    expect(fee.value).toBe('100.000');
    expect(screen.getByText('$100.000 son 10.000 fichas.')).toBeDefined();
  });

  it('guarda los cambios en la base', async () => {
    const deps = await openApp();
    fireEvent.change(await screen.findByLabelText('Nombre de la casa'), {
      target: { value: 'Donde Iván' },
    });
    fireEvent.change(screen.getByLabelText('Valor de la ficha (mesa libre)'), {
      target: { value: '1.000' },
    });
    fireEvent.change(screen.getByLabelText('Nequi'), { target: { value: ' 300 000 0000 ' } });
    expect(screen.getByText('$100.000 son 100 fichas.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajustes' }));
    expect(await screen.findByText('Guardado.')).toBeDefined();
    const settings = await getSettings(deps);
    expect(settings.houseName).toBe('Donde Iván');
    expect(settings.defaultChipValue).toBe(1000);
    expect(settings.accounts.nequi).toBe('300 000 0000');
  });

  it('no guarda un nombre vacío y dice qué revisar', async () => {
    await openApp();
    fireEvent.change(await screen.findByLabelText('Nombre de la casa'), {
      target: { value: '  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajustes' }));
    expect(await screen.findByText('Revisa el nombre de la casa.')).toBeDefined();
  });

  it('pide la cuota si se borra', async () => {
    await openApp();
    fireEvent.change(await screen.findByLabelText('Cuota de la casa por noche'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajustes' }));
    expect(await screen.findByText(/Escribe la cuota/)).toBeDefined();
  });

  it('cambia el PIN pidiendo el actual, y bloquear vuelve a pedirlo', async () => {
    const deps = await openApp();
    const before = (await getSettings(deps)).banker.pin;
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar PIN de banquero' }));
    await screen.findByText('Escribe tu PIN actual');
    typePin('2580');
    await screen.findByText('Escribe el PIN nuevo');
    typePin('1357');
    await screen.findByText('Escríbelo otra vez');
    typePin('1357');
    await screen.findByRole('navigation', { name: 'Secciones' });
    expect((await getSettings(deps)).banker.pin).not.toEqual(before);

    fireEvent.click(await screen.findByRole('button', { name: 'Bloquear la app' }));
    await screen.findByText('Escribe tu PIN de banquero');
    typePin('1357');
    expect(await screen.findByRole('navigation', { name: 'Secciones' })).toBeDefined();
  });

  it('cambiar el PIN con el actual malo no lo cambia', async () => {
    await openApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar PIN de banquero' }));
    typePin('0000');
    typePin('1357');
    typePin('1357');
    expect((await screen.findByText(/PIN incorrecto/)).textContent).toContain('PIN incorrecto');
    expect(screen.getByText('Escribe tu PIN actual')).toBeDefined();
  });

  it('"Revisar el celular" está en Ajustes y vuelve a Ajustes', async () => {
    await openApp();
    expect(screen.queryByRole('button', { name: 'Diagnóstico' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Revisar el celular' }));
    expect(await screen.findByText('La base de datos')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Ajustes' }).getAttribute('aria-current')).toBe(
      'page',
    );
    fireEvent.click(screen.getByRole('button', { name: '← Ajustes' }));
    expect(await screen.findByRole('button', { name: 'Revisar el celular' })).toBeDefined();
  });
});

describe('si la base no abre', () => {
  it('lo dice', async () => {
    const deps = await testDeps();
    const broken: Dependencies = {
      ...deps,
      uow: { run: () => Promise.reject(new Error('disco lleno')) },
    };
    render(<App deps={broken} photos={testPhotos()} runSelfTest={pending} />);
    expect((await screen.findByRole('alert')).textContent).toContain('disco lleno');
  });
});

describe('si una pantalla falla', () => {
  it('muestra qué pasó en vez de quedar en negro', () => {
    const Broken = (): React.JSX.Element => {
      throw new Error('se dañó algo');
    };
    // React anuncia el error en la consola; aquí se espera.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <CrashScreen>
        <Broken />
      </CrashScreen>,
    );
    quiet.mockRestore();
    expect(screen.getByRole('heading', { name: 'Algo salió mal' })).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe('se dañó algo');
    expect(screen.getByText(/Documentos\/CuentasPoker/)).toBeDefined();
  });
});

describe('bloqueo solo', () => {
  function setVisibility(state: 'hidden' | 'visible'): void {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('si la app pasa más de un minuto en el fondo, pide otra vez el PIN', async () => {
    const now = vi.spyOn(Date, 'now');
    try {
      await openApp();
      now.mockReturnValue(1_000_000);
      setVisibility('hidden');
      now.mockReturnValue(1_000_000 + 30_000);
      setVisibility('visible');
      expect(screen.getByRole('navigation', { name: 'Secciones' })).toBeDefined();

      setVisibility('hidden');
      now.mockReturnValue(1_000_000 + 30_000 + AUTO_LOCK_MS + 1);
      setVisibility('visible');
      expect(await screen.findByText('Escribe tu PIN de banquero')).toBeDefined();
      expect(screen.queryByRole('navigation')).toBeNull();
    } finally {
      now.mockRestore();
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
    }
  });
});

describe('el celular en manos del jugador', () => {
  it('mientras el jugador tiene el celular no hay pestañas', async () => {
    const deps = await testDeps();
    await setBankerPin(deps, { newPin: '2580', currentPin: null });
    await createPlayer(deps, { name: 'Ana', phone: null, pin: '1111' });
    await renderApp(deps);
    await screen.findByText('Escribe tu PIN de banquero');
    typePin('2580');
    fireEvent.click(await screen.findByRole('button', { name: 'Jugadores' }));
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reiniciar su PIN' }));
    typePin('2580');
    expect(await screen.findByText('Pásale el celular a Ana')).toBeDefined();
    await waitFor(() => {
      expect(screen.queryByRole('navigation')).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByRole('navigation', { name: 'Secciones' })).toBeDefined();
  });
});
