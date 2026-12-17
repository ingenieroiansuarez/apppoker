import { describe, expect, it } from 'vitest';
import { finalizeSession, requireOpen, startSettlement } from './session';
import { authorized, pending } from './testing/builders';

describe('estado de la partida', () => {
  it('solo la partida abierta acepta movimientos', () => {
    expect(requireOpen('open').ok).toBe(true);
    expect(requireOpen('settling')).toEqual({
      ok: false,
      error: { code: 'SESSION_NOT_OPEN', details: { status: 'settling' } },
    });
  });

  it('cerrar la mesa exige que no haya movimientos sin resolver', () => {
    expect(startSettlement('open', [authorized('p1', 1)])).toEqual({ ok: true, value: 'settling' });
    expect(startSettlement('open', [pending('p1', 1, 'tx-x')])).toEqual({
      ok: false,
      error: { code: 'SESSION_HAS_PENDING_TRANSACTIONS', details: { transactionIds: ['tx-x'] } },
    });
  });

  it('no se cierra una mesa que no está abierta', () => {
    expect(startSettlement('closed', []).ok).toBe(false);
  });

  it('solo se finaliza una partida en liquidación', () => {
    expect(finalizeSession('settling')).toEqual({ ok: true, value: 'closed' });
    expect(finalizeSession('open')).toMatchObject({
      ok: false,
      error: { code: 'SESSION_NOT_SETTLING' },
    });
  });
});
