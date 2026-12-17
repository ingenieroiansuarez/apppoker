import { describe, expect, it } from 'vitest';
import { canonicalize } from './canonical-json';
import { buildLedgerDocument, ledgerHash, toIsoUtc, type LedgerInput } from './ledger';
import type { Transaction } from './transaction';

const tx = (
  overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'playerId'>,
): Transaction => ({
  kind: 'buy_in',
  amount: 100_000,
  chips: 10_000,
  method: 'nequi',
  photoSha256: 'a'.repeat(64),
  createdAt: 1_765_000_000_000,
  confirmedAt: 1_765_000_001_000,
  authorizedAt: 1_765_000_002_000,
  rejectedAt: null,
  voidedAt: null,
  reason: null,
  ...overrides,
});

/** Partida de referencia. NO CAMBIAR: protege el formato v1 (docs/07, DT-006). */
const REFERENCE: LedgerInput = {
  session: {
    id: '0193f3a0-0000-7000-8000-000000000001',
    type: 'cash_game',
    houseFee: 100_000,
    buyIn: { amount: 100_000, chips: 10_000 },
    rebuy: { amount: 100_000, chips: 10_000 },
    addOn: null,
    payoutBps: [],
    createdAt: 1_765_000_000_000,
    closedAt: 1_765_010_000_000,
  },
  players: [
    { id: 'p-b', seat: 2, finalChips: 15_000, place: null, leftAt: null },
    { id: 'p-a', seat: 1, finalChips: 5_000, place: null, leftAt: 1_765_005_000_000 },
  ],
  transactions: [
    tx({ id: 't-2', playerId: 'p-b', createdAt: 1_765_000_100_000 }),
    tx({ id: 't-1', playerId: 'p-a' }),
    tx({
      id: 't-3',
      playerId: 'p-a',
      kind: 'rebuy',
      authorizedAt: null,
      rejectedAt: 1_765_000_200_000,
      reason: 'no llegó',
      createdAt: 1_765_000_150_000,
    }),
  ],
  expenses: [
    {
      id: 'e-1',
      description: 'Trago',
      amount: 40_000,
      paidBy: { kind: 'player', playerId: 'p-a' },
      method: 'cash',
      photoSha256: null,
      createdAt: 1_765_000_300_000,
      sharedBy: ['p-b', 'p-a'],
    },
  ],
  payouts: [
    {
      id: 'o-2',
      to: { kind: 'house' },
      amount: 100_000,
      method: 'bank',
      paidAt: 1_765_009_000_000,
    },
    {
      id: 'o-1',
      to: { kind: 'player', playerId: 'p-b' },
      amount: 50_000,
      method: null,
      paidAt: null,
    },
  ],
  debts: [{ id: 'd-1', playerId: 'p-b', amount: 50_000 }],
};

describe('huella v1', () => {
  it('vector fijo: si esta prueba falla, se cambió el formato (exige v2)', () => {
    // Verificado de forma independiente con Python (json.dumps con sort_keys + hashlib.sha256).
    expect(ledgerHash(REFERENCE)).toBe(
      '692e2e4981a8fcefb242748d6b98f46e148982a95c415a917700d522fb62d29c',
    );
  });

  it('el documento lleva la versión y fechas ISO UTC', () => {
    const json = canonicalize(buildLedgerDocument(REFERENCE));
    expect(json.startsWith('{"debts":')).toBe(true);
    expect(json).toContain('"v":1');
    expect(json).toContain('"closedAt":"2025-12-06T08:33:20.000Z"');
    expect(json).toContain('"status":"rejected"');
  });

  it('el orden de las listas de entrada no cambia la huella', () => {
    const reordered: LedgerInput = {
      ...REFERENCE,
      players: [...REFERENCE.players].reverse(),
      transactions: [...REFERENCE.transactions].reverse(),
      payouts: [...REFERENCE.payouts].reverse(),
      expenses: [{ ...REFERENCE.expenses[0]!, sharedBy: ['p-a', 'p-b'] }],
    };
    expect(ledgerHash(reordered)).toBe(ledgerHash(REFERENCE));
  });

  it('cambiar un solo peso cambia la huella', () => {
    const tampered: LedgerInput = {
      ...REFERENCE,
      debts: [{ id: 'd-1', playerId: 'p-b', amount: 50_001 }],
    };
    expect(ledgerHash(tampered)).not.toBe(ledgerHash(REFERENCE));
  });

  it('un gasto pagado por la banca se escribe como {kind: bank}', () => {
    const bankPaid: LedgerInput = {
      ...REFERENCE,
      expenses: [{ ...REFERENCE.expenses[0]!, paidBy: { kind: 'bank' } }],
    };
    expect(canonicalize(buildLedgerDocument(bankPaid))).toContain('"paidBy":{"kind":"bank"}');
  });

  it('ordena deudas y pagos por id', () => {
    const many: LedgerInput = {
      ...REFERENCE,
      debts: [
        { id: 'd-2', playerId: 'p-a', amount: -1 },
        { id: 'd-1', playerId: 'p-b', amount: 1 },
      ],
    };
    const document = buildLedgerDocument(many) as { debts: { id: string }[] };
    expect(document.debts.map((d) => d.id)).toEqual(['d-1', 'd-2']);
  });

  it('desempata movimientos de la misma hora por id', () => {
    const sameTime: LedgerInput = {
      ...REFERENCE,
      transactions: [tx({ id: 't-b', playerId: 'p-a' }), tx({ id: 't-a', playerId: 'p-a' })],
    };
    const document = buildLedgerDocument(sameTime) as { transactions: { id: string }[] };
    expect(document.transactions.map((t) => t.id)).toEqual(['t-a', 't-b']);
  });

  it('toIsoUtc rechaza fechas inválidas', () => {
    expect(toIsoUtc(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(() => toIsoUtc(1.5)).toThrow(RangeError);
  });
});
