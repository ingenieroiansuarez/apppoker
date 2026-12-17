import { describe, expect, it } from 'vitest';
import {
  buyAuthorized,
  createTestDependencies,
  expectErr,
  openCashGame,
  pinFor,
  register,
  seedPlayers,
  unwrap,
} from '../testing';
import { confirmSettlement } from './closing';
import { setPlayerActive } from './players';
import { addPlayerToSession, createCashGame, recordPlayerLeft } from './sessions';

const config = {
  houseFee: 100_000,
  buyIn: { amount: 100_000, chips: 10_000 },
  rebuy: { amount: 50_000, chips: 5_000 },
};

async function seated(deps: ReturnType<typeof createTestDependencies>, sessionId: string) {
  return deps.uow.run((repos) => repos.sessionPlayers.listBySession(sessionId));
}

describe('crear mesa libre', () => {
  it('abre la partida y sienta a los jugadores en el orden dado', async () => {
    const deps = createTestDependencies();
    const [ana, beto, caro] = await seedPlayers(deps, ['Ana', 'Beto', 'Caro']);
    const session = unwrap(
      await createCashGame(deps, { ...config, playerIds: [caro!.id, ana!.id, beto!.id] }),
    );
    expect(session).toMatchObject({
      type: 'cash_game',
      status: 'open',
      houseFee: 100_000,
      addOn: null,
      payoutBps: [],
      ledgerHash: null,
    });
    expect((await seated(deps, session.id)).map((sp) => [sp.playerId, sp.seat])).toEqual([
      [caro!.id, 1],
      [ana!.id, 2],
      [beto!.id, 3],
    ]);
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'session.create', entityId: session.id });
  });

  it('acepta cuota cero y mesa sin recargas', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = unwrap(
      await createCashGame(deps, { ...config, houseFee: 0, rebuy: null, playerIds: [ana!.id] }),
    );
    expect(session).toMatchObject({ houseFee: 0, rebuy: null });
  });

  it.each([
    [{ houseFee: -1 }, 'houseFee'],
    [{ buyIn: { amount: 0, chips: 10 } }, 'buyIn.amount'],
    [{ buyIn: { amount: 10, chips: 0 } }, 'buyIn.chips'],
    [{ rebuy: { amount: 1.5, chips: 10 } }, 'rebuy.amount'],
    [{ playerIds: [] }, 'playerIds'],
  ])('rechaza %o', async (change, field) => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const error = expectErr(
      await createCashGame(deps, { ...config, playerIds: [ana!.id], ...change }),
      'INVALID_INPUT',
    );
    expect(error.details).toEqual({ field });
    expect(await deps.uow.run((repos) => repos.sessions.list())).toEqual([]);
  });

  it('rechaza jugadores repetidos, inexistentes o inactivos', async () => {
    const deps = createTestDependencies();
    const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
    expectErr(
      await createCashGame(deps, { ...config, playerIds: [ana!.id, ana!.id] }),
      'PLAYER_ALREADY_IN_SESSION',
    );
    expectErr(
      await createCashGame(deps, { ...config, playerIds: [ana!.id, 'nadie'] }),
      'NOT_FOUND',
    );
    unwrap(await setPlayerActive(deps, { playerId: beto!.id, active: false }));
    expectErr(
      await createCashGame(deps, { ...config, playerIds: [ana!.id, beto!.id] }),
      'PLAYER_INACTIVE',
    );
  });
});

describe('llega un jugador tarde', () => {
  it('se sienta al final', async () => {
    const deps = createTestDependencies();
    const [ana, beto, caro] = await seedPlayers(deps, ['Ana', 'Beto', 'Caro']);
    const session = await openCashGame(deps, [ana!, beto!]);
    deps.clock.advance(60_000);
    const joined = unwrap(
      await addPlayerToSession(deps, { sessionId: session.id, playerId: caro!.id }),
    );
    expect(joined).toMatchObject({ seat: 3, joinedAt: deps.clock.now(), leftAt: null });
  });

  it('no entra dos veces, ni a una partida que no existe o que ya no está abierta', async () => {
    const deps = createTestDependencies();
    const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
    const session = await openCashGame(deps, [ana!]);
    expectErr(
      await addPlayerToSession(deps, { sessionId: session.id, playerId: ana!.id }),
      'PLAYER_ALREADY_IN_SESSION',
    );
    expectErr(await addPlayerToSession(deps, { sessionId: 'x', playerId: beto!.id }), 'NOT_FOUND');
    expectErr(
      await addPlayerToSession(deps, { sessionId: session.id, playerId: 'nadie' }),
      'NOT_FOUND',
    );

    await buyAuthorized(deps, session, ana!, pinFor(0));
    unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana!.id]: 10_000 }, places: {} },
      }),
    );
    expectErr(
      await addPlayerToSession(deps, { sessionId: session.id, playerId: beto!.id }),
      'SESSION_NOT_OPEN',
    );
  });
});

describe('un jugador se va antes', () => {
  it('se anotan sus fichas y la hora', async () => {
    const deps = createTestDependencies();
    const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
    const session = await openCashGame(deps, [ana!, beto!]);
    await buyAuthorized(deps, session, ana!, pinFor(0));
    const left = unwrap(
      await recordPlayerLeft(deps, {
        sessionId: session.id,
        playerId: ana!.id,
        finalChips: 12_000,
      }),
    );
    expect(left).toMatchObject({ leftAt: deps.clock.now(), finalChips: 12_000 });
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'session.player_left', after: left });
  });

  it('no se puede ir con movimientos sin resolver (BLOQUEADO)', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = await openCashGame(deps, [ana!]);
    await register(deps, session, ana!);
    expectErr(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: ana!.id, finalChips: 0 }),
      'SESSION_HAS_PENDING_TRANSACTIONS',
    );
  });

  it('rechaza fichas inválidas, partida o jugador inexistente, o irse dos veces', async () => {
    const deps = createTestDependencies();
    const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
    const session = await openCashGame(deps, [ana!]);
    const leave = (playerId: string, finalChips = 0, sessionId = session.id) =>
      recordPlayerLeft(deps, { sessionId, playerId, finalChips });
    expectErr(await leave(ana!.id, -1), 'INVALID_INPUT');
    expectErr(await leave(ana!.id, 0, 'x'), 'NOT_FOUND');
    expectErr(await leave(beto!.id), 'PLAYER_NOT_IN_SESSION');
    unwrap(await leave(ana!.id));
    expectErr(await leave(ana!.id), 'PLAYER_LEFT_SESSION');
  });

  it('solo con la partida abierta', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = await openCashGame(deps, [ana!]);
    await buyAuthorized(deps, session, ana!, pinFor(0));
    unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana!.id]: 10_000 }, places: {} },
      }),
    );
    expectErr(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: ana!.id, finalChips: 0 }),
      'SESSION_NOT_OPEN',
    );
  });
});
