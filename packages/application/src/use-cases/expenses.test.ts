import { describe, expect, it } from 'vitest';
import {
  buyAuthorized,
  createTestDependencies,
  expectErr,
  openCashGame,
  PHOTO,
  pinFor,
  seedPlayers,
  unwrap,
} from '../testing';
import { confirmSettlement } from './closing';
import { recordExpense, type RecordExpenseInput } from './expenses';
import { recordPlayerLeft } from './sessions';

async function table() {
  const deps = createTestDependencies();
  const [ana, beto, caro] = await seedPlayers(deps, ['Ana', 'Beto', 'Caro']);
  const session = await openCashGame(deps, [ana!, beto!, caro!]);
  const base: RecordExpenseInput = {
    sessionId: session.id,
    description: ' Pizza ',
    amount: 90_000,
    paidBy: { kind: 'bank' },
    method: 'cash',
    photoSha256: PHOTO,
    sharedBy: null,
  };
  return { deps, ana: ana!, beto: beto!, caro: caro!, session, base };
}

describe('gastos', () => {
  it('por defecto lo comparten los sentados en ese momento (docs/06 #13)', async () => {
    const { deps, ana, beto, caro, session, base } = await table();
    unwrap(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: beto.id, finalChips: 0 }),
    );
    const expense = unwrap(await recordExpense(deps, base));
    expect(expense).toMatchObject({
      description: 'Pizza',
      amount: 90_000,
      sharedBy: [ana.id, caro.id],
      createdAt: deps.clock.now(),
    });
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'expense.create', after: expense });
  });

  it('se puede elegir quiénes lo comparten, y lo puede pagar un jugador', async () => {
    const { deps, ana, beto, base } = await table();
    const expense = unwrap(
      await recordExpense(deps, {
        ...base,
        paidBy: { kind: 'player', playerId: ana.id },
        sharedBy: [beto.id],
        photoSha256: null,
      }),
    );
    expect(expense.sharedBy).toEqual([beto.id]);
  });

  it.each([
    [{ description: '  ' }, 'description'],
    [{ amount: 0 }, 'amount'],
    [{ photoSha256: 'x' }, 'photoSha256'],
    [{ sharedBy: [] }, 'sharedBy'],
  ])('rechaza %o', async (change, field) => {
    const { deps, base } = await table();
    const error = expectErr(await recordExpense(deps, { ...base, ...change }), 'INVALID_INPUT');
    expect(error.details).toEqual({ field });
  });

  it('rechaza repetidos y gente que no está en la partida', async () => {
    const { deps, ana, base } = await table();
    expectErr(await recordExpense(deps, { ...base, sharedBy: [ana.id, ana.id] }), 'INVALID_INPUT');
    expectErr(
      await recordExpense(deps, { ...base, sharedBy: [ana.id, 'nadie'] }),
      'PLAYER_NOT_IN_SESSION',
    );
    expectErr(
      await recordExpense(deps, { ...base, paidBy: { kind: 'player', playerId: 'nadie' } }),
      'PLAYER_NOT_IN_SESSION',
    );
  });

  it('si ya se fueron todos, hay que decir quién lo comparte', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = await openCashGame(deps, [ana!]);
    unwrap(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: ana!.id, finalChips: 0 }),
    );
    const result = await recordExpense(deps, {
      sessionId: session.id,
      description: 'Hielo',
      amount: 5_000,
      paidBy: { kind: 'bank' },
      method: 'cash',
      photoSha256: null,
      sharedBy: null,
    });
    expectErr(result, 'INVALID_INPUT');
  });

  it('solo en una partida abierta que exista', async () => {
    const { deps, ana, beto, caro, session, base } = await table();
    expectErr(await recordExpense(deps, { ...base, sessionId: 'x' }), 'NOT_FOUND');
    await buyAuthorized(deps, session, ana, pinFor(0));
    unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana.id]: 10_000, [beto.id]: 0, [caro.id]: 0 }, places: {} },
      }),
    );
    expectErr(await recordExpense(deps, base), 'SESSION_NOT_OPEN');
  });
});
