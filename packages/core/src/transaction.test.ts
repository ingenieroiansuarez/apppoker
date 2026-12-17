import { describe, expect, it } from 'vitest';
import { authorized, pending } from './testing/builders';
import {
  attachPhoto,
  authorizeTransaction,
  chipsInPlay,
  authorizeWithoutProof,
  confirmTransaction,
  countsTowardPot,
  createTransaction,
  isPlayerBlocked,
  rejectTransaction,
  transactionStatus,
  voidTransaction,
  type Transaction,
} from './transaction';

const PHOTO = 'a'.repeat(64);

function unwrap(
  result: { ok: true; value: Transaction } | { ok: false; error: unknown },
): Transaction {
  if (!result.ok) throw new Error(`se esperaba ok: ${JSON.stringify(result.error)}`);
  return result.value;
}

function ready(): Transaction {
  return unwrap(confirmTransaction(unwrap(attachPhoto(pending('p1', 50_000), PHOTO)), 10));
}

describe('createTransaction', () => {
  const base = {
    id: 't1',
    playerId: 'p1',
    kind: 'buy_in' as const,
    amount: 100_000,
    chips: 10_000,
    method: 'nequi' as const,
    photoSha256: null,
    createdAt: 5,
  };

  it('crea un movimiento pendiente', () => {
    const tx = unwrap(createTransaction(base));
    expect(transactionStatus(tx)).toBe('pending');
    expect(tx.confirmedAt).toBeNull();
  });

  it.each([0, -1, 10.5])('rechaza el monto %s', (amount) => {
    expect(createTransaction({ ...base, amount })).toEqual({
      ok: false,
      error: { code: 'INVALID_AMOUNT', details: { field: 'amount' } },
    });
  });

  it.each([-1, 1.5])('rechaza fichas %s', (chips) => {
    expect(createTransaction({ ...base, chips }).ok).toBe(false);
  });
});

describe('flujo de estados (docs/02)', () => {
  it('pendiente → lista (foto + confirmación) → autorizada', () => {
    const tx = pending('p1', 50_000);
    expect(transactionStatus(tx)).toBe('pending');
    const withPhoto = unwrap(attachPhoto(tx, PHOTO));
    expect(transactionStatus(withPhoto)).toBe('pending');
    const confirmed = unwrap(confirmTransaction(withPhoto, 10));
    expect(transactionStatus(confirmed)).toBe('ready');
    const done = unwrap(authorizeTransaction(confirmed, 20));
    expect(transactionStatus(done)).toBe('authorized');
    expect(countsTowardPot(done)).toBe(true);
  });

  it('confirmar antes de la foto también llega a lista', () => {
    const confirmed = unwrap(confirmTransaction(pending('p1', 1), 10));
    expect(transactionStatus(confirmed)).toBe('pending');
    expect(transactionStatus(unwrap(attachPhoto(confirmed, PHOTO)))).toBe('ready');
  });

  it('no se autoriza sin foto', () => {
    const confirmed = unwrap(confirmTransaction(pending('p1', 1), 10));
    expect(authorizeTransaction(confirmed, 20)).toMatchObject({
      ok: false,
      error: { code: 'TRANSACTION_MISSING_PHOTO' },
    });
  });

  it('no se autoriza sin la confirmación del jugador', () => {
    const withPhoto = unwrap(attachPhoto(pending('p1', 1), PHOTO));
    expect(authorizeTransaction(withPhoto, 20)).toMatchObject({
      ok: false,
      error: { code: 'TRANSACTION_NOT_CONFIRMED' },
    });
  });

  it('no se confirma dos veces', () => {
    expect(confirmTransaction(ready(), 11)).toMatchObject({
      ok: false,
      error: { code: 'TRANSACTION_ALREADY_CONFIRMED' },
    });
  });

  it('se rechaza con motivo, sin espacios sobrantes', () => {
    const rejected = unwrap(rejectTransaction(ready(), 30, '  no llegó la plata '));
    expect(transactionStatus(rejected)).toBe('rejected');
    expect(rejected.reason).toBe('no llegó la plata');
    expect(countsTowardPot(rejected)).toBe(false);
  });

  it('rechazar exige motivo', () => {
    expect(rejectTransaction(ready(), 30, '   ')).toEqual({
      ok: false,
      error: { code: 'REASON_REQUIRED' },
    });
  });

  it('un movimiento resuelto no se puede volver a tocar', () => {
    const rejected = unwrap(rejectTransaction(ready(), 30, 'x'));
    for (const result of [
      attachPhoto(rejected, PHOTO),
      confirmTransaction(rejected, 1),
      authorizeTransaction(rejected, 1),
      rejectTransaction(rejected, 1, 'otra vez'),
    ]) {
      expect(result).toMatchObject({ ok: false, error: { code: 'TRANSACTION_NOT_PENDING' } });
    }
  });

  it('se anula un autorizado con motivo y deja de contar', () => {
    const done = unwrap(authorizeTransaction(ready(), 20));
    const voided = unwrap(voidTransaction(done, 40, 'se registró dos veces'));
    expect(transactionStatus(voided)).toBe('voided');
    expect(countsTowardPot(voided)).toBe(false);
  });

  it('solo se anula lo autorizado, y con motivo', () => {
    expect(voidTransaction(ready(), 40, 'x')).toMatchObject({
      ok: false,
      error: { code: 'TRANSACTION_NOT_AUTHORIZED' },
    });
    const done = unwrap(authorizeTransaction(ready(), 20));
    expect(voidTransaction(done, 40, '')).toEqual({
      ok: false,
      error: { code: 'REASON_REQUIRED' },
    });
  });
});

describe('mesa sencilla (docs/03, "Mesa sencilla")', () => {
  it('el banquero autoriza sin foto y sin la confirmación del jugador', () => {
    const done = unwrap(authorizeWithoutProof(pending('p1', 100_000), 5));
    expect(transactionStatus(done)).toBe('authorized');
    expect(done).toMatchObject({ authorizedAt: 5, photoSha256: null, confirmedAt: null });
    expect(countsTowardPot(done)).toBe(true);
    expect(isPlayerBlocked('p1', [done])).toBe(false);
  });

  it('no autoriza lo que ya está resuelto', () => {
    const done = unwrap(authorizeWithoutProof(pending('p1', 1), 5));
    expect(authorizeWithoutProof(done, 6)).toMatchObject({
      ok: false,
      error: { code: 'TRANSACTION_NOT_PENDING' },
    });
  });

  it('lo autorizado así se anula igual, con motivo', () => {
    const done = unwrap(authorizeWithoutProof(pending('p1', 1), 5));
    expect(transactionStatus(unwrap(voidTransaction(done, 6, 'Se anotó dos veces')))).toBe(
      'voided',
    );
  });
});

describe('isPlayerBlocked (regla de bloqueo)', () => {
  it('bloquea con un movimiento pendiente o listo, y solo a ese jugador', () => {
    expect(isPlayerBlocked('p1', [pending('p1', 1)])).toBe(true);
    expect(isPlayerBlocked('p1', [ready()])).toBe(true);
    expect(isPlayerBlocked('p2', [pending('p1', 1)])).toBe(false);
  });

  it('no bloquea con movimientos autorizados o rechazados', () => {
    const done = unwrap(authorizeTransaction(ready(), 20));
    const rejected = unwrap(rejectTransaction(ready(), 20, 'x'));
    expect(isPlayerBlocked('p1', [done, rejected])).toBe(false);
  });
});

describe('chipsInPlay (docs/03, "Control en la mesa")', () => {
  it('suma las fichas de lo autorizado y resta las de quienes ya se fueron', () => {
    const txs = [
      authorized('p1', 100_000, 'cash', 'buy_in', 10_000),
      authorized('p2', 100_000, 'cash', 'buy_in', 10_000),
      authorized('p2', 50_000, 'cash', 'rebuy', 5_000),
    ];
    expect(chipsInPlay(txs, [])).toBe(25_000);
    expect(chipsInPlay(txs, [12_000, 3_000])).toBe(10_000);
  });

  it('no cuenta lo pendiente, rechazado ni anulado', () => {
    const voided = unwrap(
      voidTransaction(authorized('p1', 1, 'cash', 'buy_in', 7_000), 9, 'Error'),
    );
    expect(chipsInPlay([pending('p1', 1), voided], [])).toBe(0);
  });
});
