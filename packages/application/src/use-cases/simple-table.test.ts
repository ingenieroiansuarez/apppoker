import { transactionStatus } from '@poker/core';
import { describe, expect, it } from 'vitest';
import { createTestDependencies, expectErr, seedPlayers, unwrap } from '../testing';
import { confirmSettlement, finalizeSession, markPayoutPaid } from './closing';
import { listPlayers, updatePlayer } from './players';
import { getSessionView } from './queries';
import {
  addNumberedPlayer,
  addPlayerToSession,
  createCashGame,
  createSimpleCashGame,
  MAX_SIMPLE_PLAYERS,
} from './sessions';
import { registerTransaction } from './transactions';

const config = {
  houseFee: 100_000,
  buyIn: { amount: 100_000, chips: 10_000 },
  rebuy: { amount: 100_000, chips: 10_000 },
};

type Deps = ReturnType<typeof createTestDependencies>;

async function simpleTable(deps: Deps, playerCount: number) {
  const session = unwrap(await createSimpleCashGame(deps, { ...config, playerCount }));
  const view = unwrap(await getSessionView(deps, session.id));
  return { session, players: view.players.map((p) => p.player) };
}

const buy = (deps: Deps, sessionId: string, playerId: string, kind: 'buy_in' | 'rebuy') =>
  registerTransaction(deps, { sessionId, playerId, kind, method: 'cash', photoSha256: null });

describe('mesa sencilla (docs/03, "Mesa sencilla")', () => {
  it('sienta a los jugadores por número, en orden', async () => {
    const deps = createTestDependencies();
    const { session, players } = await simpleTable(deps, 4);
    expect(session).toMatchObject({ simple: true, type: 'cash_game', status: 'open' });
    expect(players.map((p) => p.name)).toEqual([
      'Jugador 1',
      'Jugador 2',
      'Jugador 3',
      'Jugador 4',
    ]);
    expect(players.every((p) => p.sessionId === session.id && p.pin === null)).toBe(true);
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'session.create', entityId: session.id });
  });

  it('los números no entran a la lista del grupo', async () => {
    const deps = createTestDependencies();
    await seedPlayers(deps, ['Ana']);
    await simpleTable(deps, 3);
    expect((await listPlayers(deps)).map((p) => p.name)).toEqual(['Ana']);
  });

  it('el movimiento queda autorizado de una vez, sin foto ni PIN, y nadie queda bloqueado', async () => {
    const deps = createTestDependencies();
    const { session, players } = await simpleTable(deps, 2);
    const tx = unwrap(await buy(deps, session.id, players[0]!.id, 'buy_in'));
    expect(transactionStatus(tx)).toBe('authorized');
    expect(tx).toMatchObject({ photoSha256: null, confirmedAt: null, amount: 100_000 });
    const view = unwrap(await getSessionView(deps, session.id));
    expect(view.pot).toBe(100_000);
    expect(view.players.some((p) => p.blocked)).toBe(false);
    const actions = (await deps.uow.run((repos) => repos.audit.list())).map((a) => a.action);
    expect(actions.slice(-2)).toEqual(['transaction.create', 'transaction.authorize']);
  });

  it('las reglas de compra siguen: sin entrada no hay recarga, ni dos entradas', async () => {
    const deps = createTestDependencies();
    const { session, players } = await simpleTable(deps, 1);
    expectErr(await buy(deps, session.id, players[0]!.id, 'rebuy'), 'PURCHASE_NOT_AVAILABLE');
    unwrap(await buy(deps, session.id, players[0]!.id, 'buy_in'));
    expectErr(await buy(deps, session.id, players[0]!.id, 'buy_in'), 'PURCHASE_NOT_AVAILABLE');
    expect(transactionStatus(unwrap(await buy(deps, session.id, players[0]!.id, 'rebuy')))).toBe(
      'authorized',
    );
  });

  it('una mesa normal sigue pidiendo foto y PIN', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = unwrap(await createCashGame(deps, { ...config, playerIds: [ana!.id] }));
    expect(session.simple).toBe(false);
    expect(transactionStatus(unwrap(await buy(deps, session.id, ana!.id, 'buy_in')))).toBe(
      'pending',
    );
  });

  it('llega uno más: se sienta con el número siguiente', async () => {
    const deps = createTestDependencies();
    const { session } = await simpleTable(deps, 3);
    const seat = unwrap(await addNumberedPlayer(deps, { sessionId: session.id }));
    expect(seat.seat).toBe(4);
    const view = unwrap(await getSessionView(deps, session.id));
    expect(view.players.at(-1)?.player.name).toBe('Jugador 4');
  });

  it('a la mesa sencilla no se sienta un jugador del grupo, ni un número a una mesa normal', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const { session, players } = await simpleTable(deps, 1);
    expectErr(
      await addPlayerToSession(deps, { sessionId: session.id, playerId: ana!.id }),
      'INVALID_INPUT',
    );
    const normal = unwrap(await createCashGame(deps, { ...config, playerIds: [ana!.id] }));
    expectErr(await addNumberedPlayer(deps, { sessionId: normal.id }), 'INVALID_INPUT');
    expectErr(
      await addPlayerToSession(deps, { sessionId: normal.id, playerId: players[0]!.id }),
      'NOT_FOUND',
    );
    expectErr(await createCashGame(deps, { ...config, playerIds: [players[0]!.id] }), 'NOT_FOUND');
  });

  it.each([0, -1, 1.5, MAX_SIMPLE_PLAYERS + 1])('rechaza %s jugadores', async (playerCount) => {
    const deps = createTestDependencies();
    expectErr(await createSimpleCashGame(deps, { ...config, playerCount }), 'INVALID_INPUT');
  });

  it('valida la cuota y la entrada como cualquier mesa', async () => {
    const deps = createTestDependencies();
    expectErr(
      await createSimpleCashGame(deps, { ...config, houseFee: -1, playerCount: 2 }),
      'INVALID_INPUT',
    );
  });

  it(`no pasa de ${String(MAX_SIMPLE_PLAYERS)} jugadores`, async () => {
    const deps = createTestDependencies();
    const { session } = await simpleTable(deps, MAX_SIMPLE_PLAYERS);
    expectErr(await addNumberedPlayer(deps, { sessionId: session.id }), 'INVALID_INPUT');
    expectErr(await addNumberedPlayer(deps, { sessionId: 'no-existe' }), 'NOT_FOUND');
  });

  it('se le puede poner nombre a un número durante la noche', async () => {
    const deps = createTestDependencies();
    const { session, players } = await simpleTable(deps, 2);
    unwrap(await updatePlayer(deps, { playerId: players[1]!.id, name: 'Beto', phone: null }));
    const view = unwrap(await getSessionView(deps, session.id));
    expect(view.players.map((p) => p.player.name)).toEqual(['Jugador 1', 'Beto']);
    expect(await listPlayers(deps)).toEqual([]);
  });

  it('se liquida y se cierra como cualquier mesa libre', async () => {
    const deps = createTestDependencies();
    const { session, players } = await simpleTable(deps, 2);
    const [one, two] = [players[0]!, players[1]!];
    unwrap(await buy(deps, session.id, one.id, 'buy_in'));
    unwrap(await buy(deps, session.id, two.id, 'buy_in'));
    unwrap(await buy(deps, session.id, two.id, 'rebuy'));
    const { settlement, payouts } = unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [one.id]: 20_000, [two.id]: 10_000 }, places: {} },
      }),
    );
    expect(settlement.pot).toBe(200_000);
    for (const payout of payouts) {
      unwrap(
        await markPayoutPaid(deps, { payoutId: payout.id, method: 'cash', photoSha256: null }),
      );
    }
    const { session: closed } = unwrap(await finalizeSession(deps, { sessionId: session.id }));
    expect(closed.status).toBe('closed');
    expect(closed.ledgerHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
