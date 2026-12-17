import { isSha256Hex } from '@poker/core';
import { describe, expect, it } from 'vitest';
import {
  buyAuthorized,
  createTestDependencies,
  expectErr,
  openCashGame,
  PHOTO,
  pinFor,
  register,
  seedPlayers,
  unwrap,
} from '../testing';
import {
  accountsForSession,
  confirmSettlement,
  finalizeSession,
  markPayoutPaid,
  previewSettlement,
} from './closing';
import { recordExpense } from './expenses';
import { recordPlayerLeft } from './sessions';

/** Ana y Beto compran una vez cada uno; Ana termina con 15.000 fichas y Beto con 5.000. */
async function twoPlayerNight(options: { readonly houseFee?: number } = {}) {
  const deps = createTestDependencies();
  const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
  const session = await openCashGame(deps, [ana!, beto!]);
  if (options.houseFee !== undefined) {
    await deps.uow.run((repos) =>
      repos.sessions.update({ ...session, houseFee: options.houseFee! }),
    );
  }
  await buyAuthorized(deps, session, ana!, pinFor(0));
  await buyAuthorized(deps, session, beto!, pinFor(1));
  const outcome = { finalChips: { [ana!.id]: 15_000, [beto!.id]: 5_000 }, places: {} };
  return { deps, ana: ana!, beto: beto!, session, outcome };
}

describe('vista previa del cierre', () => {
  it('calcula sin guardar nada', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    const before = await deps.uow.run((repos) => repos.audit.list());
    const settlement = unwrap(await previewSettlement(deps, { sessionId: session.id, outcome }));
    expect(settlement.players.map((p) => p.net)).toEqual([75_000, 25_000]);
    expect(await deps.uow.run((repos) => repos.audit.list())).toEqual(before);
    expect((await deps.uow.run((repos) => repos.sessions.get(session.id)))?.status).toBe('open');
  });

  it('devuelve los errores de la liquidación', async () => {
    const { deps, ana, session } = await twoPlayerNight();
    const result = await previewSettlement(deps, {
      sessionId: session.id,
      outcome: { finalChips: { [ana.id]: 15_000 }, places: {} },
    });
    expectErr(result, 'MISSING_FINAL_CHIPS');
    expectErr(
      await previewSettlement(deps, { sessionId: 'x', outcome: { finalChips: {}, places: {} } }),
      'NOT_FOUND',
    );
  });
});

describe('confirmar la liquidación', () => {
  it('pasa la partida a cierre, guarda fichas y crea los pagos de la casa y los jugadores', async () => {
    const { deps, ana, beto, session, outcome } = await twoPlayerNight();
    const { settlement, payouts } = unwrap(
      await confirmSettlement(deps, { sessionId: session.id, outcome }),
    );
    expect(settlement.pot).toBe(100_000);
    expect(payouts.map((p) => [p.to, p.amount, p.paidAt])).toEqual([
      [{ kind: 'house' }, 100_000, null],
      [{ kind: 'player', playerId: ana.id }, 75_000, null],
      [{ kind: 'player', playerId: beto.id }, 25_000, null],
    ]);
    const stored = await deps.uow.run(async (repos) => ({
      session: await repos.sessions.get(session.id),
      seated: await repos.sessionPlayers.listBySession(session.id),
      payouts: await repos.payouts.listBySession(session.id),
    }));
    expect(stored.session).toMatchObject({ status: 'settling', settlingAt: deps.clock.now() });
    expect(stored.seated.map((sp) => sp.finalChips)).toEqual([15_000, 5_000]);
    expect(stored.payouts).toEqual(payouts);
  });

  it('sin cuota no hay pago a la casa, y quien queda en cero no tiene pago', async () => {
    const { deps, ana, beto, session } = await twoPlayerNight({ houseFee: 0 });
    const { payouts } = unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana.id]: 20_000, [beto.id]: 0 }, places: {} },
      }),
    );
    expect(payouts.map((p) => p.to)).toEqual([{ kind: 'player', playerId: ana.id }]);
  });

  it('usa las fichas guardadas de quien se fue antes', async () => {
    const { deps, ana, beto, session } = await twoPlayerNight();
    unwrap(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: beto.id, finalChips: 5_000 }),
    );
    const { settlement } = unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        // Aunque llegue otro número para Beto, cuenta el que se anotó cuando se fue.
        outcome: { finalChips: { [ana.id]: 15_000, [beto.id]: 999 }, places: {} },
      }),
    );
    expect(settlement.players.map((p) => p.net)).toEqual([75_000, 25_000]);
  });

  it('no cierra con movimientos sin resolver', async () => {
    const { deps, ana, session, outcome } = await twoPlayerNight();
    await register(deps, session, ana, 'rebuy');
    expectErr(
      await confirmSettlement(deps, { sessionId: session.id, outcome }),
      'SESSION_HAS_PENDING_TRANSACTIONS',
    );
  });

  it('no cierra dos veces, ni una partida que no existe, ni con datos que no cuadran', async () => {
    const { deps, ana, session, outcome } = await twoPlayerNight();
    expectErr(await confirmSettlement(deps, { sessionId: 'x', outcome }), 'NOT_FOUND');
    expectErr(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana.id]: 15_000 }, places: {} },
      }),
      'MISSING_FINAL_CHIPS',
    );
    expect((await deps.uow.run((repos) => repos.sessions.get(session.id)))?.status).toBe('open');
    unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    expectErr(
      await confirmSettlement(deps, { sessionId: session.id, outcome }),
      'SESSION_NOT_OPEN',
    );
  });
});

describe('pagos del cierre', () => {
  it('se marcan con medio, foto y hora, una sola vez', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    const { payouts } = unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    const payout = payouts[1]!;
    const paid = unwrap(
      await markPayoutPaid(deps, { payoutId: payout.id, method: 'daviplata', photoSha256: PHOTO }),
    );
    expect(paid).toMatchObject({
      method: 'daviplata',
      photoSha256: PHOTO,
      paidAt: deps.clock.now(),
    });
    expectErr(
      await markPayoutPaid(deps, { payoutId: payout.id, method: 'cash', photoSha256: null }),
      'PAYOUT_ALREADY_PAID',
    );
  });

  it('rechaza pago inexistente o foto inválida', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    const { payouts } = unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    expectErr(
      await markPayoutPaid(deps, { payoutId: 'x', method: 'cash', photoSha256: null }),
      'NOT_FOUND',
    );
    expectErr(
      await markPayoutPaid(deps, { payoutId: payouts[0]!.id, method: 'cash', photoSha256: 'mal' }),
      'INVALID_INPUT',
    );
  });

  it('con la partida cerrada ya no se marcan pagos', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    const { payouts } = unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    unwrap(
      await markPayoutPaid(deps, { payoutId: payouts[0]!.id, method: 'cash', photoSha256: null }),
    );
    unwrap(await finalizeSession(deps, { sessionId: session.id }));
    expectErr(
      await markPayoutPaid(deps, { payoutId: payouts[1]!.id, method: 'cash', photoSha256: null }),
      'SESSION_NOT_SETTLING',
    );
  });

  it('si la partida del pago no existe, es NOT_FOUND', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    const { payouts } = unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    await deps.uow.run((repos) => repos.payouts.update({ ...payouts[0]!, sessionId: 'x' }));
    expectErr(
      await markPayoutPaid(deps, { payoutId: payouts[0]!.id, method: 'cash', photoSha256: null }),
      'NOT_FOUND',
    );
  });
});

describe('finalizar la partida', () => {
  it('exige pagar primero a la casa', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    expectErr(await finalizeSession(deps, { sessionId: session.id }), 'HOUSE_PAYOUT_PENDING');
  });

  it('solo desde el cierre, y de una partida que exista', async () => {
    const { deps, session } = await twoPlayerNight();
    expectErr(await finalizeSession(deps, { sessionId: session.id }), 'SESSION_NOT_SETTLING');
    expectErr(await finalizeSession(deps, { sessionId: 'x' }), 'NOT_FOUND');
  });

  it('los pagos que faltan pasan a deudas y queda la huella', async () => {
    const { deps, ana, session, outcome } = await twoPlayerNight();
    const { payouts } = unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    unwrap(
      await markPayoutPaid(deps, { payoutId: payouts[0]!.id, method: 'cash', photoSha256: null }),
    );
    unwrap(
      await markPayoutPaid(deps, { payoutId: payouts[2]!.id, method: 'cash', photoSha256: null }),
    );
    deps.clock.advance(1_000);
    const { session: closed, debts } = unwrap(
      await finalizeSession(deps, { sessionId: session.id }),
    );
    expect(closed).toMatchObject({ status: 'closed', closedAt: deps.clock.now() });
    expect(isSha256Hex(closed.ledgerHash ?? '')).toBe(true);
    expect(debts).toEqual([
      {
        id: expect.any(String) as string,
        playerId: ana.id,
        amount: 75_000,
        originSessionId: session.id,
        createdAt: deps.clock.now(),
      },
    ]);
    expect(await deps.uow.run((repos) => repos.debts.list())).toEqual(debts);
    expectErr(await finalizeSession(deps, { sessionId: session.id }), 'SESSION_NOT_SETTLING');
  });
});

describe('cuadre por cuenta', () => {
  it('suma lo cobrado y lo pagado por medio de pago', async () => {
    const { deps, session, outcome } = await twoPlayerNight();
    unwrap(
      await recordExpense(deps, {
        sessionId: session.id,
        description: 'Hielo',
        amount: 10_000,
        paidBy: { kind: 'bank' },
        method: 'cash',
        photoSha256: null,
        sharedBy: null,
      }),
    );
    const { payouts } = unwrap(await confirmSettlement(deps, { sessionId: session.id, outcome }));
    unwrap(
      await markPayoutPaid(deps, { payoutId: payouts[0]!.id, method: 'cash', photoSha256: null }),
    );
    const accounts = unwrap(await accountsForSession(deps, { sessionId: session.id }));
    const line = (method: string) => accounts.lines.find((l) => l.method === method);
    expect(line('nequi')).toMatchObject({ collected: 200_000, net: 200_000 });
    expect(line('cash')).toMatchObject({ paidOut: 100_000, bankExpenses: 10_000, net: -110_000 });
    expect(accounts.total).toBe(90_000);
    expectErr(await accountsForSession(deps, { sessionId: 'x' }), 'NOT_FOUND');
  });
});

describe('torneo (la creación llega en H3; aquí se prueba el cierre)', () => {
  it('liquida por puestos y guarda el puesto, sin fichas', async () => {
    const deps = createTestDependencies();
    const [ana, beto, caro] = await seedPlayers(deps, ['Ana', 'Beto', 'Caro']);
    const cash = await openCashGame(deps, [ana!, beto!, caro!]);
    const session = { ...cash, type: 'tournament_freezeout' as const, payoutBps: [7_000, 3_000] };
    await deps.uow.run((repos) => repos.sessions.update(session));
    for (const [index, player] of [ana!, beto!, caro!].entries()) {
      await buyAuthorized(deps, session, player, pinFor(index));
    }
    const { settlement } = unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: {}, places: { [caro!.id]: 1, [ana!.id]: 2 } },
      }),
    );
    expect(settlement.players.map((p) => p.prize)).toEqual([60_000, 0, 140_000]);
    const seated = await deps.uow.run((repos) => repos.sessionPlayers.listBySession(session.id));
    expect(seated.map((sp) => [sp.place, sp.finalChips])).toEqual([
      [2, null],
      [null, null],
      [1, null],
    ]);
  });
});
