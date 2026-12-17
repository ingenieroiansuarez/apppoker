import {
  createPlayer,
  getSessionView,
  listSessions,
  setBankerPin,
  updateSettings,
  type Dependencies,
} from '@poker/application';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { handleBack } from '../back-button';
import { ContactsProvider, type ContactPicker } from '../contacts';
import { DepsProvider, PhotosProvider } from '../deps-context';
import type { Photos } from '../photos';
import { testDeps, testPhotos } from '../testing/test-deps';
import { chipsFor } from './new-cash-game-screen';
import { forgetLastSession, SessionsScreen } from './sessions-screen';

afterEach(() => {
  cleanup();
  forgetLastSession();
});

const click = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const clickSoon = async (name: string | RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name }));
};
function typePin(pin: string): void {
  for (const digit of pin) click(digit);
}

async function setup(
  names: readonly string[] = ['Ana', 'Beto'],
  photos: Photos = testPhotos(),
  contacts: ContactPicker | null = null,
): Promise<Dependencies> {
  const deps = await testDeps();
  await setBankerPin(deps, { newPin: BANKER_PIN, currentPin: null });
  for (const [index, name] of names.entries()) {
    const pin = String(index + 1).repeat(4);
    const created = await createPlayer(deps, { name, phone: null, pin });
    if (!created.ok) throw new Error('no se creó el jugador');
  }
  render(
    <DepsProvider value={deps}>
      <PhotosProvider value={photos}>
        <ContactsProvider value={contacts}>
          <SessionsScreen />
        </ContactsProvider>
      </PhotosProvider>
    </DepsProvider>,
  );
  return deps;
}

/** Abre una mesa con los jugadores en el orden dado. */
async function openTable(seats: readonly string[]): Promise<void> {
  await clickSoon('Nueva mesa libre');
  for (const name of seats) await clickSoon(new RegExp(`^\\d* ?${name}$`));
  click('Abrir la mesa');
  await screen.findByRole('button', { name: '← Mesas' });
}

const BANKER_PIN = '2580';

/** La banca le pasa el celular al jugador, él pone su PIN y la banca lo recupera con el suyo. */
async function playerConfirms(name: string, pin: string): Promise<void> {
  await clickSoon(`Pasarle el celular a ${name}`);
  await screen.findByText(`Pásale el celular a ${name}`);
  typePin(pin);
  expect(await screen.findByText('Devuélvele el celular a la banca')).toBeDefined();
  typePin(BANKER_PIN);
}

/** De la mesa al botón de compra del jugador, y el método. */
async function startPurchase(name: string, method: string): Promise<void> {
  await clickSoon(new RegExp(`^\\d+${name}`));
  const picker = await screen.findByRole('group', { name: /^(Entrada|Recarga) de/ });
  fireEvent.click(within(picker).getByRole('button', { name: new RegExp(`^${method}`) }));
}

describe('fichas', () => {
  it('con ficha de $10, $100.000 son 10.000 fichas; si no da entero, null', () => {
    expect(chipsFor(100_000, 10)).toBe(10_000);
    expect(chipsFor(100_000, 3)).toBeNull();
    expect(chipsFor(null, 10)).toBeNull();
    expect(chipsFor(100_000, 0)).toBeNull();
  });
});

describe('mesa nueva', () => {
  it('sin mesas lo dice', async () => {
    await setup();
    expect(await screen.findByText('No hay mesas abiertas.')).toBeDefined();
  });

  it('propone $100.000 de cuota y de entrada (10.000 fichas) y numera los puestos al tocar', async () => {
    await setup(['Ana', 'Beto', 'Caro']);
    await clickSoon('Nueva mesa libre');
    expect((await screen.findByLabelText<HTMLInputElement>('Cuota de la casa')).value).toBe(
      '100.000',
    );
    expect(screen.getAllByText('Son 10.000 fichas.')).toHaveLength(2);
    click(/Caro/);
    click(/Ana/);
    // El nombre accesible es el jugador y su puesto (la ficha con las iniciales es decorativa).
    expect(screen.getByRole('button', { name: 'Caro1', pressed: true })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Ana2', pressed: true })).toBeDefined();
    click(/Caro/);
    expect(screen.getByRole('button', { name: 'Ana1', pressed: true })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Caro', pressed: false })).toBeDefined();
  });

  it('pide jugadores y montos que den fichas enteras', async () => {
    await setup();
    await clickSoon('Nueva mesa libre');
    await screen.findByLabelText('Entrada');
    click('Abrir la mesa');
    expect((await screen.findByRole('alert')).textContent).toBe('Escoge los jugadores de la mesa.');
    fireEvent.change(screen.getByLabelText('Entrada'), { target: { value: '100.005' } });
    expect(screen.getAllByText('No da fichas enteras.')).toHaveLength(1);
    click('Abrir la mesa');
    expect((await screen.findByRole('alert')).textContent).toContain('La entrada debe dar fichas');
    // Con ficha de $0 no es que "no dé fichas enteras": falta el valor.
    fireEvent.change(screen.getByLabelText('Valor de la ficha'), { target: { value: '0' } });
    expect(screen.getAllByText('Escribe el valor de la ficha (mayor que cero).')).toHaveLength(2);
  });

  it('sin recarga, la mesa no la ofrece', async () => {
    const deps = await setup(['Ana']);
    await clickSoon('Nueva mesa libre');
    fireEvent.click(await screen.findByLabelText('Se permite recargar'));
    expect(screen.queryByLabelText('Recarga')).toBeNull();
    click(/Ana/);
    click('Abrir la mesa');
    await screen.findByRole('button', { name: '← Mesas' });
    const [summary] = await listSessions(deps);
    expect(summary?.session.rebuy).toBeNull();
  });

  it('cancelar vuelve a la lista', async () => {
    await setup();
    await clickSoon('Nueva mesa libre');
    await clickSoon('Cancelar');
    expect(await screen.findByRole('button', { name: 'Nueva mesa libre' })).toBeDefined();
  });
});

describe('movimientos en la mesa', () => {
  it('entrada completa: método, foto, PIN del jugador y autorización', async () => {
    const deps = await setup();
    await openTable(['Ana', 'Beto']);
    expect(screen.getByText('$0', { selector: 'p' })).toBeDefined();

    await startPurchase('Ana', 'Nequi');
    expect(await screen.findByText('Ana: foto del comprobante')).toBeDefined();
    click('Tomar foto');
    expect(await screen.findByText('Ana: falta su PIN')).toBeDefined();
    expect(screen.getByText(/Entrada de \$100\.000 por Nequi \(10\.000 fichas\)/)).toBeDefined();
    await playerConfirms('Ana', '1111');
    await clickSoon('La plata llegó: autorizar');
    expect((await screen.findByText(/autorizada/)).textContent).toBe(
      'Ana: entrada autorizada. Entrégale 10.000 fichas.',
    );
    expect(screen.getByText('$100.000', { selector: 'p' })).toBeDefined();

    const [summary] = await listSessions(deps);
    expect(summary?.pot).toBe(100_000);
  });

  it('al escoger el medio se ve la cuenta; el cuadre suma por medio y las fichas en juego', async () => {
    const deps = await setup(['Ana', 'Beto']);
    await updateSettings(deps, {
      houseName: 'La casa',
      defaultHouseFee: 100_000,
      defaultChipValue: 10,
      accounts: { nequi: '300 111 2222', daviplata: null, bank: 'Bancolombia 123-45' },
    });
    await openTable(['Ana', 'Beto']);
    await clickSoon(/^\d+Ana/);
    const picker = await screen.findByRole('group', { name: /^Entrada de/ });
    expect(within(picker).getByRole('button', { name: /Nequi.*300 111 2222/ })).toBeDefined();
    expect(within(picker).getByRole('button', { name: /Banco.*Bancolombia 123-45/ })).toBeDefined();
    fireEvent.click(within(picker).getByRole('button', { name: /^Nequi/ }));
    await clickSoon('Tomar foto');
    await playerConfirms('Ana', '1111');
    await clickSoon('La plata llegó: autorizar');
    await screen.findByText(/Entrégale/);

    const count = screen.getByRole('region', { name: 'Cuadre de esta noche' });
    const value = (label: string) => within(count).getByText(label).nextElementSibling?.textContent;
    expect(value('Nequi')).toBe('$100.000');
    expect(value('Efectivo')).toBe('$0');
    expect(value('Total')).toBe('$100.000');
    expect(value('Fichas en juego')).toBe('10.000');
  });

  it('el PIN malo no confirma y el jugador sigue bloqueado', async () => {
    await setup();
    await openTable(['Ana', 'Beto']);
    await startPurchase('Beto', 'Efectivo');
    await clickSoon('Tomar foto');
    await clickSoon('Pasarle el celular a Beto');
    typePin('1111');
    expect((await screen.findByText(/PIN incorrecto/)).textContent).toContain('PIN incorrecto');
    // En manos del jugador no hay botones de la banca: para salir, la banca pone su PIN.
    expect(screen.queryByRole('button', { name: 'Seguir después' })).toBeNull();
    click('Soy la banca');
    typePin('1111');
    expect(await screen.findByText('PIN incorrecto.')).toBeDefined();
    typePin(BANKER_PIN);
    await clickSoon('Seguir después');
    expect(await screen.findByText(/Beto queda en BLOQUEO/)).toBeDefined();
    const row = screen.getByRole('button', { name: /^\d+Beto/ });
    expect(within(row).getByText('BLOQUEADO')).toBeDefined();
  });

  it('un movimiento a medias se retoma desde "Por resolver" y se puede rechazar con motivo', async () => {
    const deps = await setup();
    await openTable(['Ana', 'Beto']);
    await startPurchase('Ana', 'Daviplata');
    await clickSoon('Seguir después');
    expect(await screen.findByRole('heading', { name: 'Por resolver (1)' })).toBeDefined();

    click(/Falta la foto/);
    await clickSoon('Rechazar');
    click('Rechazar el movimiento');
    expect((await screen.findByRole('alert')).textContent).toBe('Escribe el motivo.');
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'La transferencia no llegó' },
    });
    click('Rechazar el movimiento');
    expect(await screen.findByText('Se rechazó la entrada de Ana.')).toBeDefined();
    expect(screen.queryByRole('heading', { name: /Por resolver/ })).toBeNull();
    expect(screen.getByText(/Rechazada: La transferencia no llegó/)).toBeDefined();

    // Rechazada no cuenta: Ana vuelve a poder hacer su entrada.
    await clickSoon(/^\d+Ana/);
    expect(await screen.findByRole('group', { name: 'Entrada de $100.000' })).toBeDefined();
    const [summary] = await listSessions(deps);
    expect(summary?.pot).toBe(0);
  });

  it('con la entrada hecha ofrece la recarga; anular con motivo la saca del pozo', async () => {
    const deps = await setup();
    await openTable(['Ana']);
    await startPurchase('Ana', 'Efectivo');
    await clickSoon('Tomar foto');
    await playerConfirms('Ana', '1111');
    await clickSoon('La plata llegó: autorizar');
    await screen.findByText(/Entrégale/);

    await clickSoon(/^\d+Ana/);
    expect(await screen.findByRole('group', { name: 'Recarga de $100.000' })).toBeDefined();
    click('← La mesa');

    await clickSoon('Anular');
    fireEvent.change(await screen.findByLabelText('Motivo'), {
      target: { value: 'Se registró dos veces' },
    });
    click('Anular el movimiento');
    expect(await screen.findByText('Movimiento anulado.')).toBeDefined();
    const [summary] = await listSessions(deps);
    expect(summary?.pot).toBe(0);
    expect(screen.getByText(/Anulada: Se registró dos veces/)).toBeDefined();
  });

  it('cancelar la cámara no cambia nada; un error de la cámara se muestra', async () => {
    await setup(['Ana'], testPhotos(['cancel', new Error('Sin permiso de cámara.')]));
    await openTable(['Ana']);
    await startPurchase('Ana', 'Nequi');
    await clickSoon('Tomar foto');
    expect(await screen.findByRole('button', { name: 'Tomar foto' })).toBeDefined();
    await clickSoon('Elegir de la galería');
    expect((await screen.findByText('Sin permiso de cámara.')).textContent).toBe(
      'Sin permiso de cámara.',
    );
  });

  it('el banquero ve la foto antes de autorizar', async () => {
    await setup(['Ana']);
    await openTable(['Ana']);
    await startPurchase('Ana', 'Nequi');
    await clickSoon('Tomar foto');
    await playerConfirms('Ana', '1111');
    const img = await screen.findByRole<HTMLImageElement>('img', { name: 'Comprobante' });
    expect(img.src.startsWith('data:image/jpeg;base64,')).toBe(true);
  });
});

describe('llegadas y salidas', () => {
  it('un jugador que llega tarde se sienta al final', async () => {
    const deps = await setup(['Ana', 'Beto']);
    await openTable(['Ana']);
    await clickSoon('Sentar a otro jugador');
    await clickSoon('Beto');
    expect(await screen.findByRole('group', { name: /^Entrada de/ })).toBeDefined();
    const [summary] = await listSessions(deps);
    const view = await getSessionView(deps, summary?.session.id ?? '');
    expect(view.ok && view.value.players.map((p) => [p.player.name, p.seat.seat])).toEqual([
      ['Ana', 1],
      ['Beto', 2],
    ]);
  });

  it('si ya están todos, lo dice', async () => {
    await setup(['Ana']);
    await openTable(['Ana']);
    await clickSoon('Sentar a otro jugador');
    expect(await screen.findByText(/Todos los jugadores activos ya están/)).toBeDefined();
  });

  it('se va con sus fichas y se le paga al cierre; ya no puede comprar', async () => {
    await setup(['Ana', 'Beto']);
    await openTable(['Ana', 'Beto']);
    await clickSoon(/^\d+Beto/);
    await clickSoon('Se va de la mesa');
    click('Anotar las fichas');
    expect((await screen.findByRole('alert')).textContent).toContain('Cuenta sus fichas');
    fireEvent.change(screen.getByLabelText('Fichas con las que se va'), {
      target: { value: '0' },
    });
    click('Anotar las fichas');
    expect(
      await screen.findByText('Beto se fue con 0 fichas. Se le paga al cierre.'),
    ).toBeDefined();
    await clickSoon(/^\d+Beto/);
    expect(await screen.findByText(/Se fue con 0 fichas/)).toBeDefined();
    expect(screen.queryByRole('group', { name: /^Entrada de/ })).toBeNull();
  });

  it('no se va con más fichas de las que hay en juego, y la salida se corrige con motivo', async () => {
    await setup(['Ana', 'Beto']);
    await openTable(['Ana', 'Beto']);
    await startPurchase('Ana', 'Nequi');
    await clickSoon('Tomar foto');
    await playerConfirms('Ana', '1111');
    await clickSoon('La plata llegó: autorizar');
    await screen.findByText(/Entrégale/);

    await clickSoon(/^\d+Ana/);
    await clickSoon('Se va de la mesa');
    expect(screen.getByText(/En juego hay 10\.000 fichas/)).toBeDefined();
    const field = screen.getByLabelText('Fichas con las que se va');
    fireEvent.change(field, { target: { value: '12000' } });
    click('Anotar las fichas');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No hay tantas fichas en juego: como mucho 10.000.',
    );
    fireEvent.change(field, { target: { value: '8000' } });
    expect(screen.getByText(/Equivalen a \$80\.000/)).toBeDefined();
    click('Anotar las fichas');
    await screen.findByText('Ana se fue con 8.000 fichas. Se le paga al cierre.');
    // La salida queda en Movimientos.
    const moves = screen.getByRole('region', { name: 'Movimientos' });
    expect(within(moves).getByText(/Ana se fue con 8\.000 fichas/)).toBeDefined();

    await clickSoon(/^\d+Ana/);
    await clickSoon('Corregir la salida');
    fireEvent.change(await screen.findByLabelText('Motivo'), {
      target: { value: 'Eran 9.000' },
    });
    click('Corregir la salida');
    expect(await screen.findByRole('button', { name: 'Se va de la mesa' })).toBeDefined();
  });

  it('Atrás vuelve de la ficha a la mesa y a la lista; con el jugador en el PIN no hace nada', async () => {
    await setup(['Ana', 'Beto']);
    await openTable(['Ana', 'Beto']);
    await startPurchase('Ana', 'Nequi');
    await clickSoon('Tomar foto');
    await clickSoon('Pasarle el celular a Ana');
    await screen.findByText('Pásale el celular a Ana');
    act(() => {
      expect(handleBack()).toBe(true);
    });
    expect(screen.getByText('Pásale el celular a Ana')).toBeDefined();

    click('Soy la banca');
    typePin(BANKER_PIN);
    await screen.findByText('Ana: falta su PIN');
    act(() => {
      handleBack();
    });
    expect(await screen.findByText(/Ana queda en BLOQUEO/)).toBeDefined();
    await clickSoon(/^\d+Beto/);
    await screen.findByRole('group', { name: /^Entrada de/ });
    act(() => {
      handleBack();
    });
    expect(await screen.findByRole('button', { name: '← Mesas' })).toBeDefined();
    act(() => {
      handleBack();
    });
    expect(await screen.findByRole('button', { name: 'Nueva mesa libre' })).toBeDefined();
    expect(handleBack()).toBe(false);
  });

  it('no se puede ir con un movimiento sin resolver', async () => {
    await setup(['Ana']);
    await openTable(['Ana']);
    await startPurchase('Ana', 'Nequi');
    await clickSoon('Seguir después');
    await clickSoon(/^\d+Ana/);
    expect(await screen.findByText(/BLOQUEADO: tiene un movimiento sin resolver/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Se va de la mesa' })).toBeNull();
    click('Resolver su entrada');
    expect(await screen.findByText('Ana: foto del comprobante')).toBeDefined();
  });
});

describe('lista de mesas', () => {
  it('al cambiar de pestaña y volver, abre la mesa que estaba a la vista', async () => {
    const deps = await setup(['Ana']);
    await openTable(['Ana']);
    cleanup();
    render(
      <DepsProvider value={deps}>
        <PhotosProvider value={testPhotos()}>
          <SessionsScreen />
        </PhotosProvider>
      </DepsProvider>,
    );
    expect(await screen.findByRole('button', { name: '← Mesas' })).toBeDefined();
    click('← Mesas');
    cleanup();
    render(
      <DepsProvider value={deps}>
        <SessionsScreen />
      </DepsProvider>,
    );
    expect(await screen.findByRole('button', { name: 'Nueva mesa libre' })).toBeDefined();
  });

  it('la mesa abierta aparece en "Esta noche" y se vuelve a abrir', async () => {
    await setup(['Ana']);
    await openTable(['Ana']);
    click('← Mesas');
    const row = await screen.findByRole('button', { name: /Mesa libre/ });
    expect(within(row).getByText(/1 jugadores/)).toBeDefined();
    fireEvent.click(row);
    expect(await screen.findByRole('button', { name: '← Mesas' })).toBeDefined();
  });
});

describe('mesa sencilla', () => {
  it('sin jugadores en el grupo propone la mesa sencilla con 8 por número', async () => {
    await setup([]);
    await clickSoon('Nueva mesa libre');
    expect((await screen.findByRole<HTMLInputElement>('radio', { name: /Sencilla/ })).checked).toBe(
      true,
    );
    expect(screen.getByLabelText('Cantidad de jugadores').textContent).toBe('8');
  });

  it('se abre con la cantidad, cada compra queda autorizada sin foto ni PIN, y se le pone nombre', async () => {
    const photos = testPhotos();
    const deps = await setup(['Ana'], photos);
    await clickSoon('Nueva mesa libre');
    fireEvent.click(await screen.findByRole('radio', { name: /Sencilla/ }));
    click('Uno menos');
    for (let i = 0; i < 5; i += 1) click('Uno menos');
    expect(screen.getByLabelText('Cantidad de jugadores').textContent).toBe('2');
    click('Uno más');
    click('Abrir la mesa');
    expect(await screen.findByText(/Mesa sencilla/)).toBeDefined();

    await startPurchase('Jugador 2', 'Efectivo');
    expect(
      await screen.findByText('Jugador 2: entrada anotada. Entrégale 10.000 fichas.'),
    ).toBeDefined();

    const [summary] = await listSessions(deps);
    if (summary === undefined) throw new Error('no hay mesa');
    expect(summary.session.simple).toBe(true);
    const view = await getSessionView(deps, summary.session.id);
    if (!view.ok) throw new Error('no hay vista');
    expect(view.value.transactions).toHaveLength(1);
    expect(view.value.transactions[0]?.authorizedAt).not.toBeNull();
    expect(view.value.players).toHaveLength(3);

    // Un doble toque sienta a uno solo.
    click('Sentar a otro jugador');
    click('Sentar a otro jugador');
    expect(await screen.findByText('Se sentó Jugador 4.')).toBeDefined();
    const after = await getSessionView(deps, summary.session.id);
    expect(after.ok && after.value.players).toHaveLength(4);

    await clickSoon(/^\d+Jugador 1/);
    const field = await screen.findByLabelText<HTMLInputElement>('Nombre o apodo');
    fireEvent.change(field, { target: { value: 'Pacho' } });
    click('Guardar el nombre');
    expect(await screen.findByRole('heading', { name: /Pacho/ })).toBeDefined();
  });

  it('al número se le pone nombre y celular desde los contactos', async () => {
    const contacts: ContactPicker = {
      pick: () => Promise.resolve({ name: 'Mono', phone: '3001112222' }),
    };
    const deps = await setup([], testPhotos(), contacts);
    await clickSoon('Nueva mesa libre');
    await clickSoon('Abrir la mesa');
    await clickSoon(/^\d+Jugador 3/);
    await clickSoon(/Buscar en mis contactos/);
    await screen.findByDisplayValue('Mono');
    click('Guardar el nombre');
    expect(await screen.findByRole('heading', { name: /Mono/ })).toBeDefined();
    const [summary] = await listSessions(deps);
    if (summary === undefined) throw new Error('no hay mesa');
    const view = await getSessionView(deps, summary.session.id);
    if (!view.ok) throw new Error('no hay vista');
    const mono = view.value.players.find((seat) => seat.player.name === 'Mono');
    expect(mono?.player.phone).toBe('3001112222');
  });
});
