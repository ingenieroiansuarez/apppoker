import { describe, expect, it } from 'vitest';
import { createTestDependencies, expectErr, unwrap } from '../testing';
import { setBankerPin } from './settings';
import {
  createPlayer,
  listPlayers,
  resetPlayerPin,
  setPlayerActive,
  updatePlayer,
} from './players';

describe('jugadores', () => {
  it('crea un jugador activo con su PIN guardado como hash', async () => {
    const deps = createTestDependencies();
    const player = unwrap(await createPlayer(deps, { name: ' Ana ', phone: ' 300 ', pin: '1234' }));
    expect(player).toMatchObject({
      id: 'id-0001',
      name: 'Ana',
      phone: '300',
      active: true,
      createdAt: deps.clock.now(),
      failedAttempts: 0,
      lockedUntil: null,
    });
    expect(player.pin).not.toBeNull();
    expect(await listPlayers(deps)).toEqual([player]);
  });

  it('la auditoría no guarda el PIN', async () => {
    const deps = createTestDependencies();
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: null, pin: '9753' }));
    const [entry] = await deps.uow.run((repos) => repos.audit.list());
    expect(entry).toMatchObject({
      action: 'player.create',
      after: { id: player.id, name: 'Ana', phone: null, active: true },
    });
    expect(JSON.stringify(entry)).not.toContain('9753');
    expect(JSON.stringify(entry)).not.toContain('hashHex');
  });

  it('rechaza nombre vacío o PIN inválido sin crear nada', async () => {
    const deps = createTestDependencies();
    expectErr(await createPlayer(deps, { name: ' ', phone: null, pin: '1234' }), 'INVALID_INPUT');
    expectErr(await createPlayer(deps, { name: 'Ana', phone: null, pin: '123' }), 'PIN_FORMAT');
    expect(await listPlayers(deps)).toEqual([]);
  });

  it('edita nombre y teléfono', async () => {
    const deps = createTestDependencies();
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: '300', pin: '1234' }));
    const updated = unwrap(
      await updatePlayer(deps, { playerId: player.id, name: 'Ana María', phone: '' }),
    );
    expect(updated).toMatchObject({ name: 'Ana María', phone: null, pin: player.pin });
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({
      action: 'player.update',
      before: { name: 'Ana', phone: '300' },
      after: { name: 'Ana María', phone: null },
    });
  });

  it('no edita a quien no existe ni deja el nombre vacío', async () => {
    const deps = createTestDependencies();
    expectErr(await updatePlayer(deps, { playerId: 'x', name: 'A', phone: null }), 'NOT_FOUND');
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: null, pin: '1234' }));
    expectErr(
      await updatePlayer(deps, { playerId: player.id, name: '', phone: null }),
      'INVALID_INPUT',
    );
  });

  it('desactivar no borra, y se puede reactivar', async () => {
    const deps = createTestDependencies();
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: null, pin: '1234' }));
    expect(unwrap(await setPlayerActive(deps, { playerId: player.id, active: false })).active).toBe(
      false,
    );
    expect(await listPlayers(deps)).toHaveLength(1);
    expect(unwrap(await setPlayerActive(deps, { playerId: player.id, active: true })).active).toBe(
      true,
    );
    const actions = (await deps.uow.run((repos) => repos.audit.list())).map((e) => e.action);
    expect(actions).toEqual(['player.create', 'player.deactivate', 'player.activate']);
    expectErr(await setPlayerActive(deps, { playerId: 'x', active: true }), 'NOT_FOUND');
  });

  it('el banquero reinicia el PIN y se limpia el bloqueo', async () => {
    const deps = createTestDependencies();
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: null, pin: '1234' }));
    await deps.uow.run((repos) =>
      repos.players.update({ ...player, failedAttempts: 7, lockedUntil: deps.clock.now() + 1 }),
    );
    await setBankerPin(deps, { newPin: '9999', currentPin: null });
    unwrap(await resetPlayerPin(deps, { playerId: player.id, newPin: '4321', bankerPin: '9999' }));
    const [stored] = await listPlayers(deps);
    expect(stored).toMatchObject({ failedAttempts: 0, lockedUntil: null });
    expect(stored?.pin).toEqual(await deps.pins.hash('4321'));
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'player.pin_reset', before: null, after: null });
  });

  it('no reinicia el PIN de quien no existe ni acepta un PIN inválido', async () => {
    const deps = createTestDependencies();
    await setBankerPin(deps, { newPin: '9999', currentPin: null });
    const reset = (playerId: string, newPin: string, bankerPin = '9999') =>
      resetPlayerPin(deps, { playerId, newPin, bankerPin });
    expectErr(await reset('x', '1234'), 'NOT_FOUND');
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: null, pin: '1234' }));
    expectErr(await reset(player.id, 'abcd'), 'PIN_FORMAT');
  });

  it('reiniciar el PIN de un jugador pide el PIN del banquero', async () => {
    const deps = createTestDependencies();
    await setBankerPin(deps, { newPin: '9999', currentPin: null });
    const player = unwrap(await createPlayer(deps, { name: 'Ana', phone: null, pin: '1234' }));
    expectErr(
      await resetPlayerPin(deps, { playerId: player.id, newPin: '4321', bankerPin: '1234' }),
      'PIN_INVALID',
    );
    const [stored] = await listPlayers(deps);
    expect(stored?.pin).toEqual(await deps.pins.hash('1234'));
    // El intento fallido cuenta para el bloqueo del banquero.
    const settings = await deps.uow.run((repos) => repos.settings.get());
    expect(settings.banker.failedAttempts).toBe(1);
  });
});
