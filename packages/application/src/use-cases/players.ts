import { err, ok } from '@poker/core';
import { appError } from '../errors';
import type { Player } from '../model';
import { isValidPinFormat } from '../pin';
import type { Dependencies } from '../ports';
import { checkBankerPin } from './settings';
import {
  audit,
  BANKER,
  inTransaction,
  notFound,
  requiredText,
  type AppResult,
  type Tx,
} from './support';

/** Lo que se audita de un jugador: nunca el PIN. */
const publicView = (player: Player) => ({
  id: player.id,
  name: player.name,
  phone: player.phone,
  active: player.active,
});

const cleanPhone = (phone: string | null): string | null => {
  const trimmed = phone?.trim() ?? '';
  return trimmed.length === 0 ? null : trimmed;
};

/** Los jugadores del grupo. Los números de una mesa sencilla no aparecen: son solo de esa noche. */
export function listPlayers(deps: Dependencies): Promise<Player[]> {
  return deps.uow.run(async (repos) =>
    (await repos.players.list()).filter((player) => player.sessionId === null),
  );
}

export interface CreatePlayerInput {
  readonly name: string;
  readonly phone: string | null;
  readonly pin: string;
}

export function createPlayer(
  deps: Dependencies,
  input: CreatePlayerInput,
): Promise<AppResult<Player>> {
  return inTransaction(deps, async (tx) => {
    const name = requiredText(input.name, 'name');
    if (!name.ok) return name;
    if (!isValidPinFormat(input.pin)) return err(appError('PIN_FORMAT'));

    const player: Player = {
      id: deps.ids.next(),
      name: name.value,
      phone: cleanPhone(input.phone),
      active: true,
      createdAt: tx.now,
      pin: await deps.pins.hash(input.pin),
      failedAttempts: 0,
      lockedUntil: null,
      sessionId: null,
    };
    await tx.repos.players.insert(player);
    await audit(
      tx,
      BANKER,
      'player.create',
      { type: 'player', id: player.id },
      null,
      publicView(player),
    );
    return ok(player);
  });
}

async function loadPlayer(tx: Tx, playerId: string): Promise<AppResult<Player>> {
  const player = await tx.repos.players.get(playerId);
  return player === null ? notFound('player', playerId) : ok(player);
}

export function updatePlayer(
  deps: Dependencies,
  input: { readonly playerId: string; readonly name: string; readonly phone: string | null },
): Promise<AppResult<Player>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadPlayer(tx, input.playerId);
    if (!loaded.ok) return loaded;
    const name = requiredText(input.name, 'name');
    if (!name.ok) return name;
    const updated: Player = { ...loaded.value, name: name.value, phone: cleanPhone(input.phone) };
    await tx.repos.players.update(updated);
    await audit(
      tx,
      BANKER,
      'player.update',
      { type: 'player', id: updated.id },
      publicView(loaded.value),
      publicView(updated),
    );
    return ok(updated);
  });
}

/** Desactivar no borra: el jugador deja de aparecer para partidas nuevas (nada se borra). */
export function setPlayerActive(
  deps: Dependencies,
  input: { readonly playerId: string; readonly active: boolean },
): Promise<AppResult<Player>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadPlayer(tx, input.playerId);
    if (!loaded.ok) return loaded;
    const updated: Player = { ...loaded.value, active: input.active };
    await tx.repos.players.update(updated);
    await audit(
      tx,
      BANKER,
      input.active ? 'player.activate' : 'player.deactivate',
      { type: 'player', id: updated.id },
      publicView(loaded.value),
      publicView(updated),
    );
    return ok(updated);
  });
}

/** El banquero reinicia el PIN de un jugador (queda en auditoría y en el resumen de la noche). */
export function resetPlayerPin(
  deps: Dependencies,
  input: { readonly playerId: string; readonly newPin: string; readonly bankerPin: string },
): Promise<AppResult<void>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadPlayer(tx, input.playerId);
    if (!loaded.ok) return loaded;
    if (!isValidPinFormat(input.newPin)) return err(appError('PIN_FORMAT'));
    // Solo el banquero reinicia un PIN (docs/01): así nadie cambia el PIN de otro para confirmar por él.
    const banker = await checkBankerPin(tx, input.bankerPin);
    if (!banker.ok) return banker;
    const pin = await deps.pins.hash(input.newPin);
    await tx.repos.players.update({ ...loaded.value, pin, failedAttempts: 0, lockedUntil: null });
    await audit(tx, BANKER, 'player.pin_reset', { type: 'player', id: input.playerId }, null, null);
    return ok(undefined);
  });
}
