import { describe, expect, it } from 'vitest';
import { pendingPayoutBalance, reconcileAccounts, type AccountPayout } from './accounts';
import { settle, type SettlementInput } from './settlement';
import { authorized, pending } from './testing/builders';

describe('Caso de prueba 4 (docs/03 v2): cuadre por cuenta con varios medios y deuda', () => {
  const transactions = [
    authorized('X', 50_000, 'nequi', 'buy_in', 5_000),
    authorized('X', 50_000, 'cash', 'rebuy', 5_000),
    authorized('Y', 50_000, 'daviplata', 'buy_in', 5_000),
    authorized('Z', 50_000, 'bank', 'buy_in', 5_000),
    authorized('Z', 50_000, 'nequi', 'rebuy', 5_000),
  ];
  const expense = {
    id: 'comida',
    amount: 30_000,
    paidBy: { kind: 'bank' as const },
    method: 'cash' as const,
    sharedBy: ['X', 'Y', 'Z'],
  };
  const input: SettlementInput = {
    players: [
      { id: 'X', seat: 1 },
      { id: 'Y', seat: 2 },
      { id: 'Z', seat: 3 },
    ],
    transactions,
    houseFee: 100_000,
    expenses: [expense],
    outcome: {
      kind: 'cash_game',
      chipsSold: 25_000,
      finalChips: new Map([
        ['X', 0],
        ['Y', 15_000],
        ['Z', 10_000],
      ]),
    },
  };
  const payouts: AccountPayout[] = [
    { amount: 100_000, method: 'bank', paidAt: 1 }, // casa
    { amount: 80_000, method: 'nequi', paidAt: 2 }, // Y
    { amount: -10_000, method: 'daviplata', paidAt: 3 }, // X le paga a la banca
    { amount: 50_000, method: null, paidAt: null }, // Z: no se le paga → deuda
  ];

  it('la liquidación coincide con la tabla del documento', () => {
    const result = settle(input);
    if (!result.ok) throw new Error('se esperaba ok');
    expect(result.value.pot).toBe(150_000);
    expect(result.value.bankPaidExpenses).toBe(30_000);
    expect(result.value.players.map((p) => [p.playerId, p.prize, p.net, p.result])).toEqual([
      ['X', 0, -10_000, -100_000],
      ['Y', 90_000, 80_000, 40_000],
      ['Z', 60_000, 50_000, -40_000],
    ]);
  });

  it('movimiento neto por cuenta', () => {
    const reconciliation = reconcileAccounts({
      transactions,
      payouts,
      expenses: [expense],
      previousDebtPayments: [],
    });
    expect(reconciliation.lines.map((line) => [line.method, line.net])).toEqual([
      ['cash', 20_000],
      ['nequi', 20_000],
      ['daviplata', 60_000],
      ['bank', -50_000],
    ]);
    expect(reconciliation.lines[2]).toEqual({
      method: 'daviplata',
      collected: 50_000,
      paidOut: 0,
      bankExpenses: 0,
      received: 10_000,
      net: 60_000,
    });
    expect(reconciliation.total).toBe(50_000);
  });

  it('el total de las cuentas es igual a lo que la banca todavía debe', () => {
    const reconciliation = reconcileAccounts({
      transactions,
      payouts,
      expenses: [expense],
      previousDebtPayments: [],
    });
    expect(pendingPayoutBalance(payouts)).toBe(50_000);
    expect(reconciliation.total).toBe(pendingPayoutBalance(payouts));
  });

  it('noche siguiente: la deuda pagada va en una línea aparte', () => {
    const reconciliation = reconcileAccounts({
      transactions: [],
      payouts: [],
      expenses: [],
      previousDebtPayments: [
        { amount: 50_000, method: 'nequi' },
        { amount: -5_000, method: 'cash' },
      ],
    });
    expect(reconciliation.total).toBe(0);
    expect(reconciliation.previousDebts.get('nequi')).toBe(-50_000);
    expect(reconciliation.previousDebts.get('cash')).toBe(5_000);
    expect(reconciliation.previousDebtsTotal).toBe(-45_000);
  });
});

describe('reconcileAccounts', () => {
  it('ignora movimientos sin autorizar y gastos pagados por jugadores', () => {
    const reconciliation = reconcileAccounts({
      transactions: [pending('X', 999)],
      payouts: [],
      expenses: [{ amount: 1_000, paidBy: { kind: 'player', playerId: 'X' }, method: 'cash' }],
      previousDebtPayments: [],
    });
    expect(reconciliation.total).toBe(0);
  });

  it('lanza si un pago hecho no tiene medio', () => {
    expect(() =>
      reconcileAccounts({
        transactions: [],
        payouts: [{ amount: 1, method: null, paidAt: 1 }],
        expenses: [],
        previousDebtPayments: [],
      }),
    ).toThrow(/medio de pago/);
  });

  it('lanza con un medio de pago desconocido', () => {
    expect(() =>
      reconcileAccounts({
        transactions: [],
        payouts: [],
        expenses: [],
        previousDebtPayments: [{ amount: 1, method: 'bitcoin' as never }],
      }),
    ).toThrow(/desconocido/);
  });
});
