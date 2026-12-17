import { describe, expect, it } from 'vitest';
import {
  buyAuthorized,
  createTestDependencies,
  expectErr,
  openCashGame,
  pinFor,
  playCase1Night,
  unwrap,
} from '../testing';
import { accountsForSession, confirmSettlement } from './closing';
import { listOpenDebts, payDebt } from './debts';

async function nightWithDebtForB() {
  const deps = createTestDependencies();
  const night = await playCase1Night(deps, { leaveUnpaid: 'B' });
  const [debt] = night.debts;
  if (debt === undefined) throw new Error('se esperaba una deuda');
  return { deps, night, debt };
}

describe('deudas entre noches', () => {
  it('la deuda aparece con su saldo', async () => {
    const { deps, night, debt } = await nightWithDebtForB();
    expect(debt).toMatchObject({ playerId: night.players.B.id, amount: 188_333 });
    expect(await listOpenDebts(deps)).toEqual([{ debt, paid: 0, balance: 188_333 }]);
  });

  it('pagos parciales bajan el saldo; al saldarla deja de aparecer', async () => {
    const { deps, debt } = await nightWithDebtForB();
    const first = unwrap(
      await payDebt(deps, { debtId: debt.id, amount: 88_333, method: 'cash', sessionId: null }),
    );
    expect(first).toMatchObject({ debtId: debt.id, amount: 88_333, sessionId: null });
    expect(await listOpenDebts(deps)).toEqual([{ debt, paid: 88_333, balance: 100_000 }]);

    expectErr(
      await payDebt(deps, { debtId: debt.id, amount: 100_001, method: 'cash', sessionId: null }),
      'DEBT_PAYMENT_EXCEEDS_BALANCE',
    );
    unwrap(
      await payDebt(deps, { debtId: debt.id, amount: 100_000, method: 'nequi', sessionId: null }),
    );
    expect(await listOpenDebts(deps)).toEqual([]);
    expectErr(
      await payDebt(deps, { debtId: debt.id, amount: 1, method: 'cash', sessionId: null }),
      'DEBT_ALREADY_SETTLED',
    );
  });

  it.each([0, -1, 1.5])('rechaza el monto %s (debe tener el signo de la deuda)', async (amount) => {
    const { deps, debt } = await nightWithDebtForB();
    expectErr(
      await payDebt(deps, { debtId: debt.id, amount, method: 'cash', sessionId: null }),
      'INVALID_INPUT',
    );
  });

  it('una deuda del jugador con la banca se paga con monto negativo', async () => {
    const deps = createTestDependencies();
    const night = await playCase1Night(deps);
    // A quedó debiendo $20.000 (neto negativo); su pago se marcó en la noche. Se simula una deuda así.
    await deps.uow.run((repos) =>
      repos.debts.insert({
        id: 'deuda-a',
        playerId: night.players.A.id,
        amount: -20_000,
        originSessionId: night.session.id,
        createdAt: deps.clock.now(),
      }),
    );
    expectErr(
      await payDebt(deps, { debtId: 'deuda-a', amount: 20_000, method: 'cash', sessionId: null }),
      'INVALID_INPUT',
    );
    unwrap(
      await payDebt(deps, { debtId: 'deuda-a', amount: -20_000, method: 'cash', sessionId: null }),
    );
    expect(await listOpenDebts(deps)).toEqual([]);
  });

  it('pagada durante otra noche entra en el cuadre de esa noche, aparte', async () => {
    const { deps, night, debt } = await nightWithDebtForB();
    const tonight = await openCashGame(deps, [night.players.A, night.players.C]);
    unwrap(
      await payDebt(deps, {
        debtId: debt.id,
        amount: 188_333,
        method: 'nequi',
        sessionId: tonight.id,
      }),
    );
    const accounts = unwrap(await accountsForSession(deps, { sessionId: tonight.id }));
    // El cuadre cuenta lo que entra a las cuentas de la banca: pagarle a B es plata que sale.
    expect(accounts.previousDebtsTotal).toBe(-188_333);
    expect(accounts.previousDebts.get('nequi')).toBe(-188_333);
    // Y no se mezcla con la plata de esta noche.
    expect(accounts.total).toBe(0);
  });

  it('no se paga en una partida que no existe o que no está abierta', async () => {
    const { deps, night, debt } = await nightWithDebtForB();
    expectErr(
      await payDebt(deps, { debtId: debt.id, amount: 1, method: 'cash', sessionId: 'x' }),
      'NOT_FOUND',
    );
    expectErr(
      await payDebt(deps, {
        debtId: debt.id,
        amount: 1,
        method: 'cash',
        sessionId: night.session.id,
      }),
      'SESSION_NOT_OPEN',
    );
    const tonight = await openCashGame(deps, [night.players.A]);
    await buyAuthorized(deps, tonight, night.players.A, pinFor(0));
    unwrap(
      await confirmSettlement(deps, {
        sessionId: tonight.id,
        outcome: { finalChips: { [night.players.A.id]: 10_000 }, places: {} },
      }),
    );
    expectErr(
      await payDebt(deps, { debtId: debt.id, amount: 1, method: 'cash', sessionId: tonight.id }),
      'SESSION_NOT_OPEN',
    );
  });

  it('una deuda que no existe es NOT_FOUND', async () => {
    expectErr(
      await payDebt(createTestDependencies(), {
        debtId: 'x',
        amount: 1,
        method: 'cash',
        sessionId: null,
      }),
      'NOT_FOUND',
    );
  });
});
