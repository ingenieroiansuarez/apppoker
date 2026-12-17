import { describe, expect, it } from 'vitest';
import { accountsForSession, listOpenDebts, payDebt } from '@poker/application';
import {
  createTestDependencies,
  openCashGame,
  playCase1Night,
  unwrap,
} from '@poker/application/testing';
import { createSqliteTestDependencies } from './testing';

/**
 * Prueba de integración: la noche completa del caso 1 (docs/03) con los casos de uso reales sobre
 * SQLite. Debe dar exactamente lo mismo que con los repositorios en memoria, huella incluida: así se
 * prueba que SQLite guarda y devuelve cada dato sin cambiarlo.
 */
describe('Caso de prueba 1 sobre SQLite', () => {
  it('da lo mismo que en memoria: liquidación, pagos, huella y auditoría', async () => {
    const memory = createTestDependencies();
    const sqlite = await createSqliteTestDependencies();
    const expected = await playCase1Night(memory);
    const actual = await playCase1Night(sqlite);

    expect(actual.settlement).toEqual(expected.settlement);
    expect(actual.payouts).toEqual(expected.payouts);
    expect(actual.closed).toEqual(expected.closed);
    expect(actual.closed.ledgerHash).toMatch(/^[0-9a-f]{64}$/);

    const auditOf = (deps: typeof memory) => deps.uow.run((repos) => repos.audit.list());
    expect(await auditOf(sqlite)).toEqual(await auditOf(memory));
  });

  it('con un pago pendiente, la deuda queda igual que en memoria y se paga otra noche', async () => {
    const memory = await playCase1Night(createTestDependencies(), { leaveUnpaid: 'B' });
    const deps = await createSqliteTestDependencies();
    const night = await playCase1Night(deps, { leaveUnpaid: 'B' });
    expect(night.debts).toEqual(memory.debts);
    expect(night.closed.ledgerHash).toBe(memory.closed.ledgerHash);

    const [debt] = night.debts;
    const tonight = await openCashGame(deps, [night.players.A, night.players.C]);
    unwrap(
      await payDebt(deps, {
        debtId: debt!.id,
        amount: 188_333,
        method: 'nequi',
        sessionId: tonight.id,
      }),
    );
    expect(await listOpenDebts(deps)).toEqual([]);
    const accounts = unwrap(await accountsForSession(deps, { sessionId: tonight.id }));
    expect(accounts.previousDebtsTotal).toBe(-188_333);
  });

  it('después de cerrar, SQLite no deja tocar la partida ni aunque se salte los casos de uso', async () => {
    const deps = await createSqliteTestDependencies();
    const night = await playCase1Night(deps);
    const id = night.session.id;
    await expect(
      deps.driver.run('UPDATE sessions SET house_fee = 0 WHERE id = ?', [id]),
    ).rejects.toThrow('La partida está cerrada');
    await expect(
      deps.driver.run('UPDATE transactions SET amount = 1 WHERE session_id = ?', [id]),
    ).rejects.toThrow('La partida está cerrada');
    await expect(deps.driver.run('DELETE FROM transactions')).rejects.toThrow('Nada se borra');
  });
});
