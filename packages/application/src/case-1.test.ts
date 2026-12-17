import { isSha256Hex } from '@poker/core';
import { describe, expect, it } from 'vitest';
import { createTestDependencies, playCase1Night } from './testing';

/**
 * Prueba de punta a punta del caso 1 (docs/03), solo con casos de uso. La misma función corre luego
 * sobre SQLite en `storage-sqlite` (prueba de integración).
 */
describe('Caso de prueba 1 (docs/03) con casos de uso', () => {
  it('la liquidación coincide con la tabla del documento', async () => {
    const { settlement } = await playCase1Night(createTestDependencies());
    expect(settlement).toMatchObject({ totalIn: 600_000, houseFee: 100_000, pot: 500_000 });
    expect(settlement.players.map((p) => [p.net, p.result])).toEqual([
      [-20_000, -200_000],
      [188_333, 108_333],
      [226_667, 66_667],
      [105_000, -75_000],
    ]);
  });

  it('crea un pago por la casa y uno por cada jugador con neto distinto de cero', async () => {
    const { payouts } = await playCase1Night(createTestDependencies());
    expect(payouts.map((p) => p.amount)).toEqual([100_000, -20_000, 188_333, 226_667, 105_000]);
  });

  it('cierra con huella y sin deudas si todo se pagó', async () => {
    const { closed, debts } = await playCase1Night(createTestDependencies());
    expect(closed.status).toBe('closed');
    expect(isSha256Hex(closed.ledgerHash ?? '')).toBe(true);
    expect(debts).toEqual([]);
  });

  it('la huella es la misma si la noche se repite igual, y cambia si algo cambia', async () => {
    const first = await playCase1Night(createTestDependencies());
    const second = await playCase1Night(createTestDependencies());
    const withDebt = await playCase1Night(createTestDependencies(), { leaveUnpaid: 'B' });
    expect(second.closed.ledgerHash).toBe(first.closed.ledgerHash);
    expect(withDebt.closed.ledgerHash).not.toBe(first.closed.ledgerHash);
  });

  it('todo queda en la auditoría, sin un solo PIN', async () => {
    const deps = createTestDependencies();
    await playCase1Night(deps);
    const audit = await deps.uow.run((repos) => repos.audit.list());
    const actions = new Set(audit.map((e) => e.action));
    for (const action of [
      'player.create',
      'session.create',
      'transaction.create',
      'transaction.confirm',
      'transaction.authorize',
      'expense.create',
      'session.settle',
      'payout.paid',
      'session.finalize',
    ]) {
      expect(actions).toContain(action);
    }
    expect(JSON.stringify(audit)).not.toMatch(/"(1111|2222|3333|4444)"/);
  });
});
