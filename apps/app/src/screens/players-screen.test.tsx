import {
  createPlayer,
  listPlayers,
  setBankerPin,
  unlockApp,
  type Dependencies,
  type Player,
} from '@poker/application';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanContact, ContactsProvider, type ContactPicker } from '../contacts';
import { DepsProvider } from '../deps-context';
import { testDeps } from '../testing/test-deps';
import { PlayersScreen, sameNameAs, sortPlayers } from './players-screen';

afterEach(cleanup);

function typePin(pin: string): void {
  for (const digit of pin) fireEvent.click(screen.getByRole('button', { name: digit }));
}

async function renderScreen(
  setup?: (deps: Dependencies) => Promise<void>,
  contacts: ContactPicker | null = null,
): Promise<Dependencies> {
  const deps = await testDeps();
  await setup?.(deps);
  render(
    <DepsProvider value={deps}>
      <ContactsProvider value={contacts}>
        <PlayersScreen />
      </ContactsProvider>
    </DepsProvider>,
  );
  return deps;
}

const add = (deps: Dependencies, name: string, phone: string | null = null) =>
  createPlayer(deps, { name, phone, pin: '1111' });

const player = (id: string, name: string, active = true): Player => ({
  id,
  name,
  phone: null,
  active,
  createdAt: 0,
  pin: null,
  failedAttempts: 0,
  lockedUntil: null,
  sessionId: null,
});

describe('orden y nombres repetidos', () => {
  it('ordena como una agenda en español', () => {
    const sorted = sortPlayers([player('1', 'zoe'), player('2', 'Ángela'), player('3', 'beto')]);
    expect(sorted.map((p) => p.name)).toEqual(['Ángela', 'beto', 'zoe']);
  });

  it('detecta el mismo nombre sin importar mayúsculas ni tildes, menos el propio', () => {
    const players = [player('1', 'Iván'), player('2', 'Ana')];
    expect(sameNameAs(players, ' ivan ', null)?.id).toBe('1');
    expect(sameNameAs(players, 'Iván', '1')).toBeNull();
    expect(sameNameAs(players, 'Pedro', null)).toBeNull();
  });
});

describe('pantalla de jugadores', () => {
  it('sin jugadores explica qué hacer', async () => {
    await renderScreen();
    expect(await screen.findByText(/Todavía no hay jugadores/)).toBeDefined();
  });

  it('agrega un jugador: el banquero escribe el nombre y el jugador crea su PIN', async () => {
    const deps = await renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar jugador' }));
    fireEvent.change(screen.getByLabelText('Nombre o apodo'), { target: { value: ' Ana ' } });
    fireEvent.change(screen.getByLabelText('Celular (opcional)'), {
      target: { value: '300 111 2222' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Seguir: su PIN' }));
    expect(await screen.findByText('Pásale el celular a Ana')).toBeDefined();
    expect(screen.getByText('Ana: crea tu PIN')).toBeDefined();
    typePin('4321');
    await screen.findByText('Escríbelo otra vez');
    typePin('4321');
    expect(await screen.findByText('Ana quedó en el grupo.')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'En el grupo (1)' })).toBeDefined();

    const [saved] = await listPlayers(deps);
    expect(saved?.name).toBe('Ana');
    expect(saved?.phone).toBe('300 111 2222');
    expect(saved?.pin).not.toBeNull();
  });

  it('no deja crear un jugador sin nombre ni con un nombre repetido', async () => {
    await renderScreen((deps) => add(deps, 'Iván').then(() => undefined));
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar jugador' }));
    fireEvent.click(screen.getByRole('button', { name: 'Seguir: su PIN' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Escribe el nombre.');
    fireEvent.change(screen.getByLabelText('Nombre o apodo'), { target: { value: 'ivan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Seguir: su PIN' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Ya hay un jugador que se llama Iván',
    );
  });

  it('cancelar el PIN vuelve al formulario y cancelar el formulario vuelve a la lista', async () => {
    await renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar jugador' }));
    fireEvent.change(screen.getByLabelText('Nombre o apodo'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Seguir: su PIN' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByRole('button', { name: 'Agregar jugador' })).toBeDefined();
  });

  it('edita el nombre y el celular', async () => {
    const deps = await renderScreen((d) => add(d, 'Ana', '300').then(() => undefined));
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    fireEvent.change(screen.getByLabelText('Nombre o apodo'), { target: { value: 'Ana María' } });
    fireEvent.change(screen.getByLabelText('Celular (opcional)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect((await screen.findByRole('status')).textContent).toBe('Cambios guardados.');
    const [saved] = await listPlayers(deps);
    expect(saved?.name).toBe('Ana María');
    expect(saved?.phone).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '← Jugadores' }));
    expect(await screen.findByText('Ana María')).toBeDefined();
  });

  it('desactivar pide confirmación, no borra y se puede deshacer', async () => {
    const deps = await renderScreen((d) => add(d, 'Beto').then(() => undefined));
    fireEvent.click(await screen.findByRole('button', { name: /Beto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect((await listPlayers(deps))[0]?.active).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, desactivar a Beto' }));
    expect((await screen.findByRole('status')).textContent).toContain('quedó inactivo');
    expect((await listPlayers(deps))[0]?.active).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '← Jugadores' }));
    const inactive = await screen.findByText('Inactivos (1)');
    expect(screen.getByRole('heading', { name: 'En el grupo (0)' })).toBeDefined();
    fireEvent.click(inactive);
    fireEvent.click(screen.getByRole('button', { name: /Beto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Volver a activar' }));
    expect((await screen.findByRole('status')).textContent).toBe('Beto volvió al grupo.');
    expect((await listPlayers(deps))[0]?.active).toBe(true);
  });

  it('reiniciar el PIN: la banca pone el suyo y el jugador escribe el nuevo dos veces', async () => {
    const deps = await renderScreen(async (d) => {
      await setBankerPin(d, { newPin: '2580', currentPin: null });
      await add(d, 'Ana');
    });
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    const before = (await listPlayers(deps))[0]?.pin;
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar su PIN' }));
    expect(await screen.findByText('PIN de la banca')).toBeDefined();
    typePin('1111');
    expect(await screen.findByText('PIN incorrecto.')).toBeDefined();
    typePin('2580');
    expect(await screen.findByText('Ana: escribe tu PIN nuevo')).toBeDefined();
    typePin('9876');
    await screen.findByText('Escríbelo otra vez');
    typePin('9876');
    expect(await screen.findByText('Ana tiene PIN nuevo.')).toBeDefined();
    expect((await listPlayers(deps))[0]?.pin).not.toEqual(before);
    // El PIN del jugador no abre la app del banquero.
    expect((await unlockApp(deps, '9876')).ok).toBe(false);
  });

  it('la lista muestra el celular junto al nombre', async () => {
    await renderScreen((d) => add(d, 'Ana', '300 111').then(() => undefined));
    const row = await screen.findByRole('button', { name: /Ana/ });
    expect(within(row).getByText('300 111')).toBeDefined();
  });
});

describe('contactos del celular', () => {
  it('limpia lo que trae la libreta', () => {
    expect(cleanContact('  Juan   Pérez ', '+57 (300) 111-2222')).toEqual({
      name: 'Juan Pérez',
      phone: '+573001112222',
    });
    expect(cleanContact('Ana', undefined)).toEqual({ name: 'Ana', phone: null });
    expect(cleanContact('  ', '300')).toBeNull();
  });

  it('en la web no hay botón de contactos; se escribe a mano', async () => {
    await renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar jugador' }));
    expect(screen.queryByRole('button', { name: /Buscar en mis contactos/ })).toBeNull();
  });

  it('buscar en los contactos llena el nombre y el celular, y se pueden corregir', async () => {
    const contacts: ContactPicker = {
      pick: () => Promise.resolve({ name: 'Pacho Gómez', phone: '+573001112222' }),
    };
    const deps = await renderScreen(undefined, contacts);
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar jugador' }));
    fireEvent.click(screen.getByRole('button', { name: /Buscar en mis contactos/ }));
    const name = screen.getByLabelText<HTMLInputElement>('Nombre o apodo');
    await screen.findByDisplayValue('Pacho Gómez');
    expect(screen.getByLabelText<HTMLInputElement>('Celular (opcional)').value).toBe(
      '+573001112222',
    );
    fireEvent.change(name, { target: { value: 'Pacho' } });
    fireEvent.click(screen.getByRole('button', { name: 'Seguir: su PIN' }));
    typePin('4321');
    await screen.findByText('Escríbelo otra vez');
    typePin('4321');
    await screen.findByText('Pacho quedó en el grupo.');
    const [saved] = await listPlayers(deps);
    expect(saved?.phone).toBe('+573001112222');
  });

  it('si no escoge ninguno no cambia nada; un error se muestra', async () => {
    let answer: () => Promise<null> = () => Promise.resolve(null);
    const contacts: ContactPicker = { pick: () => answer() };
    await renderScreen(undefined, contacts);
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar jugador' }));
    fireEvent.change(screen.getByLabelText('Nombre o apodo'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: /Buscar en mis contactos/ }));
    await Promise.resolve();
    expect(screen.getByLabelText<HTMLInputElement>('Nombre o apodo').value).toBe('Ana');
    answer = () => Promise.reject(new Error('Este celular no tiene una app de contactos.'));
    fireEvent.click(screen.getByRole('button', { name: /Buscar en mis contactos/ }));
    expect(await screen.findByText('Este celular no tiene una app de contactos.')).toBeDefined();
  });
});
