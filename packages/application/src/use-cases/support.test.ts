import { ok } from '@poker/core';
import { describe, expect, it } from 'vitest';
import { createTestDependencies, InMemoryUnitOfWork } from '../testing';
import { inTransaction, nonNegativeInt, positivePesos, requiredText } from './support';

describe('inTransaction', () => {
  it('confirma lo escrito aunque el resultado sea un error de negocio', async () => {
    const deps = createTestDependencies();
    const result = await inTransaction(deps, async (tx) => {
      await tx.repos.audit.append({
        id: 'a1',
        at: tx.now,
        actor: { kind: 'banker' },
        action: 'x',
        entityType: 't',
        entityId: '1',
        before: null,
        after: null,
      });
      return requiredText('', 'name');
    });
    expect(result.ok).toBe(false);
    expect(await deps.uow.run((repos) => repos.audit.list())).toHaveLength(1);
  });

  it('deshace todo si el trabajo lanza', async () => {
    const deps = createTestDependencies();
    await expect(
      inTransaction(deps, async (tx) => {
        await tx.repos.settings.save({ ...(await tx.repos.settings.get()), houseName: 'Otra' });
        throw new Error('falla a mitad');
      }),
    ).rejects.toThrow('falla a mitad');
    const settings = await deps.uow.run((repos) => repos.settings.get());
    expect(settings.houseName).toBe('La casa');
  });

  it('después de una transacción fallida, la siguiente corre normal', async () => {
    const uow = new InMemoryUnitOfWork();
    await expect(uow.run(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(uow.run(() => Promise.resolve(42))).resolves.toBe(42);
  });

  it('las transacciones corren una tras otra, nunca intercaladas', async () => {
    const uow = new InMemoryUnitOfWork();
    const order: string[] = [];
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = uow.run(async () => {
      order.push('lenta:inicio');
      await gate;
      order.push('lenta:fin');
    });
    const fast = uow.run(() => {
      order.push('rápida');
      return Promise.resolve();
    });
    for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
    expect(order).toEqual(['lenta:inicio']);
    release();
    await Promise.all([slow, fast]);
    expect(order).toEqual(['lenta:inicio', 'lenta:fin', 'rápida']);
  });

  it('usa la misma hora en toda la transacción', async () => {
    const deps = createTestDependencies();
    const seen = await inTransaction(deps, (tx) => {
      deps.clock.advance(1_000);
      return Promise.resolve(ok(tx.now));
    });
    expect(seen).toEqual(ok(1_765_000_000_000));
  });
});

describe('validaciones de entrada', () => {
  it('requiredText recorta espacios y rechaza el texto vacío', () => {
    expect(requiredText('  Ana ', 'name')).toEqual(ok('Ana'));
    expect(requiredText('   ', 'name')).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', details: { field: 'name' } },
    });
  });

  it.each([0, -1, 1.5, Number.NaN, 2 ** 53])('positivePesos rechaza %s', (value) => {
    expect(positivePesos(value, 'amount').ok).toBe(false);
  });

  it('positivePesos acepta enteros positivos', () => {
    expect(positivePesos(1, 'amount')).toEqual(ok(1));
  });

  it.each([-1, 0.5, Number.POSITIVE_INFINITY])('nonNegativeInt rechaza %s', (value) => {
    expect(nonNegativeInt(value, 'fee').ok).toBe(false);
  });

  it('nonNegativeInt acepta el cero', () => {
    expect(nonNegativeInt(0, 'fee')).toEqual(ok(0));
  });
});
