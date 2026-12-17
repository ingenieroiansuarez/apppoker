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
import { getSessionView, listSessions } from './queries';
import { rejectTransaction } from './transactions';

describe('listSessions', () => {
  it('sin partidas devuelve una lista vacía', async () => {
    expect(await listSessions(createTestDependencies())).toEqual([]);
  });

  it('lista de la más reciente a la más vieja, con jugadores y pozo autorizado', async () => {
    const deps = createTestDependencies();
    const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
    const first = await openCashGame(deps, [ana!, beto!]);
    await buyAuthorized(deps, first, ana!, pinFor(0));
    await register(deps, first, beto!); // pendiente: no cuenta
    deps.clock.advance(60_000);
    const second = await openCashGame(deps, [ana!]);

    const summaries = await listSessions(deps);
    expect(summaries.map((s) => s.session.id)).toEqual([second.id, first.id]);
    expect(summaries[1]).toMatchObject({ playerCount: 2, pot: 100_000 });
    expect(summaries[0]).toMatchObject({ playerCount: 1, pot: 0 });
  });
});

describe('getSessionView', () => {
  it('una partida que no existe es NOT_FOUND', async () => {
    expectErr(await getSessionView(createTestDependencies(), 'no-existe'), 'NOT_FOUND');
  });

  it('muestra a cada jugador en orden de asiento con lo que puso y si está bloqueado', async () => {
    const deps = createTestDependencies();
    const [ana, beto, caro] = await seedPlayers(deps, ['Ana', 'Beto', 'Caro']);
    const session = await openCashGame(deps, [caro!, ana!, beto!]);

    await buyAuthorized(deps, session, ana!, pinFor(0));
    await buyAuthorized(deps, session, ana!, pinFor(0), 'rebuy');
    await register(deps, session, beto!); // sin resolver: bloquea
    const rejected = await register(deps, session, caro!);
    unwrap(await rejectTransaction(deps, { transactionId: rejected.id, reason: 'foto borrosa' }));

    const view = unwrap(await getSessionView(deps, session.id));
    expect(view.session.id).toBe(session.id);
    expect(view.pot).toBe(200_000);
    expect(view.transactions).toHaveLength(4);
    expect(
      view.players.map((p) => ({
        name: p.player.name,
        seat: p.seat.seat,
        paidIn: p.paidIn,
        chipsBought: p.chipsBought,
        blocked: p.blocked,
      })),
    ).toEqual([
      { name: 'Caro', seat: 1, paidIn: 0, chipsBought: 0, blocked: false },
      { name: 'Ana', seat: 2, paidIn: 200_000, chipsBought: 20_000, blocked: false },
      { name: 'Beto', seat: 3, paidIn: 0, chipsBought: 0, blocked: true },
    ]);
  });

  it('no deja rastro en audit_log', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = await openCashGame(deps, [ana!]);
    const before = await deps.uow.run((repos) => repos.audit.list());
    await getSessionView(deps, session.id);
    await listSessions(deps);
    expect(await deps.uow.run((repos) => repos.audit.list())).toHaveLength(before.length);
  });

  it('un jugador sentado que no existe es un error de programación', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = await openCashGame(deps, [ana!]);
    const broken = {
      ...deps,
      uow: {
        run: <T>(work: Parameters<typeof deps.uow.run<T>>[0]) =>
          deps.uow.run((repos) =>
            work({ ...repos, players: { ...repos.players, get: () => Promise.resolve(null) } }),
          ),
      },
    };
    await expect(getSessionView(broken, session.id)).rejects.toThrow('sentado pero inexistente');
  });
});
