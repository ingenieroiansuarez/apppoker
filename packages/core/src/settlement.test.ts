import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DomainErrorCode } from './errors';
import {
  assertBalanced,
  settle,
  type Settlement,
  type SettlementExpense,
  type SettlementInput,
  type SettlementPlayer,
} from './settlement';
import { authorized, pending } from './testing/builders';

function unwrap(result: ReturnType<typeof settle>): Settlement {
  if (!result.ok) throw new Error(`se esperaba ok: ${JSON.stringify(result.error)}`);
  return result.value;
}

function expectError(input: SettlementInput, code: DomainErrorCode): void {
  const result = settle(input);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe(code);
}

const seats = (...ids: string[]): SettlementPlayer[] =>
  ids.map((id, index) => ({ id, seat: index + 1 }));

/** Tabla compacta: [jugador, puso, premio, parte de gastos, reembolso, neto, resultado]. */
type Row = [string, number, number, number, number, number, number];
const rows = (settlement: Settlement): Row[] =>
  settlement.players.map((p) => [
    p.playerId,
    p.paidIn,
    p.prize,
    p.expenseShare,
    p.reimbursement,
    p.net,
    p.result,
  ]);

describe('Caso de prueba 1 (docs/03): mesa libre con gastos', () => {
  const input: SettlementInput = {
    players: seats('A', 'B', 'C', 'D'),
    transactions: [
      authorized('A', 100_000, 'cash', 'buy_in', 10_000),
      authorized('A', 100_000, 'nequi', 'rebuy', 10_000),
      authorized('B', 100_000, 'cash', 'buy_in', 10_000),
      authorized('C', 100_000, 'daviplata', 'buy_in', 10_000),
      authorized('D', 100_000, 'bank', 'buy_in', 10_000),
      authorized('D', 100_000, 'cash', 'rebuy', 10_000),
    ],
    houseFee: 100_000,
    expenses: [
      {
        id: 'trago',
        amount: 80_000,
        paidBy: { kind: 'player', playerId: 'C' },
        method: 'cash',
        sharedBy: ['A', 'B', 'C', 'D'],
      },
    ],
    outcome: {
      kind: 'cash_game',
      chipsSold: 60_000,
      finalChips: new Map([
        ['A', 0],
        ['B', 25_000],
        ['C', 20_000],
        ['D', 15_000],
      ]),
    },
  };

  it('coincide con la tabla del documento', () => {
    const settlement = unwrap(settle(input));
    expect(settlement.totalIn).toBe(600_000);
    expect(settlement.houseFee).toBe(100_000);
    expect(settlement.pot).toBe(500_000);
    expect(settlement.totalExpenses).toBe(80_000);
    expect(settlement.bankPaidExpenses).toBe(0);
    expect(settlement.warnings).toEqual([]);
    expect(rows(settlement)).toEqual([
      ['A', 200_000, 0, 20_000, 0, -20_000, -200_000],
      ['B', 100_000, 208_333, 20_000, 0, 188_333, 108_333],
      ['C', 100_000, 166_667, 20_000, 80_000, 226_667, 66_667],
      ['D', 200_000, 125_000, 20_000, 0, 105_000, -75_000],
    ]);
  });

  it('comprobaciones: netos = pozo y resultados = −cuota', () => {
    const settlement = unwrap(settle(input));
    expect(settlement.players.reduce((acc, p) => acc + p.net, 0)).toBe(500_000);
    expect(settlement.players.reduce((acc, p) => acc + p.result, 0)).toBe(-100_000);
  });

  it('solo cuentan los movimientos autorizados', () => {
    const withPending = { ...input, transactions: [...input.transactions, pending('B', 999_999)] };
    expect(unwrap(settle(withPending)).totalIn).toBe(600_000);
  });

  it('el orden de entrada de los jugadores no cambia el resultado', () => {
    const shuffled = { ...input, players: [...input.players].reverse() };
    expect(rows(unwrap(settle(shuffled)))).toEqual(rows(unwrap(settle(input))));
  });
});

describe('Caso de prueba 2 (docs/03): torneo con recompras y add-on', () => {
  const buys = (id: string, rebuys: number, addOn: boolean) => [
    authorized(id, 50_000, 'cash', 'buy_in'),
    ...Array.from({ length: rebuys }, () => authorized(id, 50_000, 'nequi', 'rebuy')),
    ...(addOn ? [authorized(id, 30_000, 'cash', 'add_on')] : []),
  ];
  const input: SettlementInput = {
    players: seats('P1', 'P2', 'P3', 'P4', 'P5', 'P6'),
    transactions: [
      ...buys('P1', 2, true),
      ...buys('P2', 1, true),
      ...buys('P3', 1, true),
      ...buys('P4', 0, true),
      ...buys('P5', 0, true),
      ...buys('P6', 0, false),
    ],
    houseFee: 100_000,
    expenses: [],
    outcome: {
      kind: 'tournament',
      payoutBps: [5_000, 3_000, 2_000],
      places: new Map([
        ['P2', 1],
        ['P5', 2],
        ['P1', 3],
      ]),
    },
  };

  it('pozo, premios, netos y resultados', () => {
    const settlement = unwrap(settle(input));
    expect(settlement.totalIn).toBe(650_000);
    expect(settlement.pot).toBe(550_000);
    expect(rows(settlement)).toEqual([
      ['P1', 180_000, 110_000, 0, 0, 110_000, -70_000],
      ['P2', 130_000, 275_000, 0, 0, 275_000, 145_000],
      ['P3', 130_000, 0, 0, 0, 0, -130_000],
      ['P4', 80_000, 0, 0, 0, 0, -80_000],
      ['P5', 80_000, 165_000, 0, 0, 165_000, 85_000],
      ['P6', 50_000, 0, 0, 0, 0, -50_000],
    ]);
    expect(settlement.players.reduce((acc, p) => acc + p.result, 0)).toBe(-100_000);
  });

  it('premios en puntos básicos: 33,33 / 33,33 / 33,34 % de 100.000', () => {
    const settlement = unwrap(
      settle({
        players: seats('X', 'Y', 'Z'),
        transactions: [authorized('X', 200_000)],
        houseFee: 100_000,
        expenses: [],
        outcome: {
          kind: 'tournament',
          payoutBps: [3_333, 3_333, 3_334],
          places: new Map([
            ['X', 1],
            ['Y', 2],
            ['Z', 3],
          ]),
        },
      }),
    );
    expect(settlement.players.map((p) => p.prize)).toEqual([33_330, 33_330, 33_340]);
  });

  it('en empate de fracciones el peso sobrante va al mejor puesto', () => {
    // Pozo 100.001 en 50/50: 50.000,5 y 50.000,5 → el 1.º se lleva el peso.
    const settlement = unwrap(
      settle({
        players: seats('X', 'Y'),
        transactions: [authorized('X', 100_001)],
        houseFee: 0,
        expenses: [],
        outcome: {
          kind: 'tournament',
          payoutBps: [5_000, 5_000],
          places: new Map([
            ['Y', 1],
            ['X', 2],
          ]),
        },
      }),
    );
    expect(settlement.players.find((p) => p.playerId === 'Y')?.prize).toBe(50_001);
  });
});

describe('Caso de prueba 3 (docs/03): errores y avisos', () => {
  const tournament = (payoutBps: number[], places: [string, number][]): SettlementInput => ({
    players: seats('A', 'B', 'C'),
    transactions: [authorized('A', 300_000)],
    houseFee: 100_000,
    expenses: [],
    outcome: { kind: 'tournament', payoutBps, places: new Map(places) },
  });
  const cashGame = (finalChips: [string, number][], chipsSold = 30_000): SettlementInput => ({
    players: seats('A', 'B', 'C'),
    transactions: [authorized('A', 300_000)],
    houseFee: 100_000,
    expenses: [],
    outcome: { kind: 'cash_game', chipsSold, finalChips: new Map(finalChips) },
  });

  it('% que suman 99 → error', () => {
    expectError(
      tournament(
        [5_000, 3_000, 1_900],
        [
          ['A', 1],
          ['B', 2],
          ['C', 3],
        ],
      ),
      'PAYOUT_PERCENTAGES_NOT_100',
    );
  });

  it('dos jugadores en el puesto 1 → error', () => {
    expectError(
      tournament(
        [6_000, 4_000],
        [
          ['A', 1],
          ['B', 1],
        ],
      ),
      'PLACE_DUPLICATED',
    );
  });

  it('falta el puesto 3 → error', () => {
    expectError(
      tournament(
        [5_000, 3_000, 2_000],
        [
          ['A', 1],
          ['B', 2],
        ],
      ),
      'PLACE_MISSING',
    );
  });

  it('más puestos pagados que jugadores → error', () => {
    expectError(tournament([2_500, 2_500, 2_500, 2_500], []), 'TOO_MANY_PAID_PLACES');
  });

  it('puesto fuera de rango o de un jugador desconocido → error', () => {
    expectError(tournament([6_000, 4_000], [['A', 3]]), 'PLACE_OUT_OF_RANGE');
    expectError(tournament([6_000, 4_000], [['A', 1.5]]), 'PLACE_OUT_OF_RANGE');
    expectError(tournament([6_000, 4_000], [['Q', 1]]), 'UNKNOWN_PLAYER');
  });

  it('% vacíos, en cero o decimales → error', () => {
    expectError(tournament([], []), 'INVALID_AMOUNT');
    expectError(tournament([10_000, 0], []), 'INVALID_AMOUNT');
    expectError(tournament([9_999.5, 0.5], []), 'INVALID_AMOUNT');
  });

  it('mesa libre con todas las fichas en 0 → error', () => {
    expectError(
      cashGame([
        ['A', 0],
        ['B', 0],
        ['C', 0],
      ]),
      'ZERO_FINAL_CHIPS',
    );
  });

  it('mesa libre: falta un jugador, fichas inválidas o jugador desconocido → error', () => {
    expectError(
      cashGame([
        ['A', 1],
        ['B', 1],
      ]),
      'MISSING_FINAL_CHIPS',
    );
    expectError(
      cashGame([
        ['A', 1],
        ['B', -1],
        ['C', 1],
      ]),
      'INVALID_AMOUNT',
    );
    expectError(
      cashGame([
        ['A', 1],
        ['B', 1],
        ['C', 1],
        ['Q', 1],
      ]),
      'UNKNOWN_PLAYER',
    );
  });

  it('fichas contadas ≠ vendidas → aviso, no error; se reparte con las contadas', () => {
    const settlement = unwrap(
      settle(
        cashGame(
          [
            ['A', 10_000],
            ['B', 10_000],
            ['C', 0],
          ],
          30_000,
        ),
      ),
    );
    expect(settlement.warnings).toEqual([
      { code: 'CHIP_COUNT_MISMATCH', counted: 20_000, sold: 30_000 },
    ]);
    expect(settlement.players.map((p) => p.prize)).toEqual([100_000, 100_000, 0]);
  });

  it('cuota de la casa mayor que lo que entró → se limita y avisa', () => {
    const settlement = unwrap(
      settle({
        ...cashGame(
          [
            ['A', 1],
            ['B', 0],
            ['C', 0],
          ],
          1,
        ),
        transactions: [authorized('A', 60_000)],
      }),
    );
    expect(settlement.houseFee).toBe(60_000);
    expect(settlement.pot).toBe(0);
    expect(settlement.warnings).toEqual([
      { code: 'HOUSE_FEE_CAPPED', requested: 100_000, applied: 60_000 },
    ]);
  });

  it('gasto de 100.000 entre 3 → 33.334 / 33.333 / 33.333 (extra al primero por asiento)', () => {
    const settlement = unwrap(
      settle({
        ...cashGame(
          [
            ['A', 1],
            ['B', 1],
            ['C', 1],
          ],
          3,
        ),
        expenses: [
          {
            id: 'g',
            amount: 100_000,
            paidBy: { kind: 'bank' },
            method: 'cash',
            sharedBy: ['C', 'B', 'A'],
          },
        ],
      }),
    );
    expect(settlement.players.map((p) => p.expenseShare)).toEqual([33_334, 33_333, 33_333]);
  });
});

describe('validación de datos', () => {
  const base: SettlementInput = {
    players: seats('A', 'B'),
    transactions: [authorized('A', 100_000)],
    houseFee: 0,
    expenses: [],
    outcome: {
      kind: 'cash_game',
      chipsSold: 2,
      finalChips: new Map([
        ['A', 1],
        ['B', 1],
      ]),
    },
  };
  const expense = (overrides: Partial<SettlementExpense>): SettlementInput => ({
    ...base,
    expenses: [
      {
        id: 'g',
        amount: 1_000,
        paidBy: { kind: 'bank' },
        method: 'cash',
        sharedBy: ['A'],
        ...overrides,
      },
    ],
  });

  it('sin jugadores, jugador repetido o asiento repetido → error', () => {
    expectError({ ...base, players: [] }, 'NO_PLAYERS');
    expectError(
      {
        ...base,
        players: [
          { id: 'A', seat: 1 },
          { id: 'A', seat: 2 },
        ],
      },
      'DUPLICATE_PLAYER',
    );
    expectError(
      {
        ...base,
        players: [
          { id: 'A', seat: 1 },
          { id: 'B', seat: 1 },
        ],
      },
      'DUPLICATE_PLAYER',
    );
  });

  it('cuota de la casa inválida → error', () => {
    expectError({ ...base, houseFee: -1 }, 'INVALID_AMOUNT');
    expectError({ ...base, houseFee: 0.5 }, 'INVALID_AMOUNT');
  });

  it('movimiento de un jugador que no está en la partida → error', () => {
    expectError({ ...base, transactions: [authorized('Q', 1)] }, 'UNKNOWN_PLAYER');
  });

  it('gastos inválidos → error', () => {
    expectError(expense({ amount: 0 }), 'INVALID_AMOUNT');
    expectError(expense({ sharedBy: [] }), 'EXPENSE_WITHOUT_SHARERS');
    expectError(expense({ sharedBy: ['A', 'A'] }), 'DUPLICATE_PLAYER');
    expectError(expense({ sharedBy: ['Q'] }), 'UNKNOWN_PLAYER');
    expectError(expense({ paidBy: { kind: 'player', playerId: 'Q' } }), 'UNKNOWN_PLAYER');
  });

  it('un gasto solo lo pagan quienes lo comparten (docs/06 #13)', () => {
    const settlement = unwrap(settle(expense({ amount: 30_000, sharedBy: ['B'] })));
    expect(settlement.players.map((p) => p.expenseShare)).toEqual([0, 30_000]);
  });

  it('assertBalanced lanza si el cuadre no da', () => {
    const settlement = unwrap(settle(base));
    expect(() => {
      assertBalanced({ ...settlement, totalIn: settlement.totalIn + 1 });
    }).toThrow(/no cuadra/);
  });
});

describe('propiedades (fast-check)', () => {
  const scenario = fc
    .record({
      players: fc.integer({ min: 1, max: 9 }),
      buys: fc.array(fc.tuple(fc.nat(), fc.integer({ min: 1, max: 2_000_000 })), { maxLength: 30 }),
      chips: fc.array(fc.integer({ min: 0, max: 500_000 }), { minLength: 9, maxLength: 9 }),
      houseFee: fc.integer({ min: 0, max: 300_000 }),
      expenses: fc.array(
        fc.record({
          amount: fc.integer({ min: 1, max: 500_000 }),
          payer: fc.option(fc.nat(), { nil: undefined }),
          sharers: fc.integer({ min: 1, max: 511 }),
        }),
        { maxLength: 6 },
      ),
    })
    .filter(({ players, chips }) => chips.slice(0, players).some((count) => count > 0));

  it('la regla 7 siempre cuadra y la suma de resultados es −cuota aplicada', async () => {
    await fc.assert(
      fc.property(scenario, ({ players, buys, chips, houseFee, expenses }) => {
        const ids = Array.from({ length: players }, (_, index) => `J${String(index)}`);
        const at = (n: number): string => ids[n % players]!;
        const input: SettlementInput = {
          players: seats(...ids),
          transactions: buys.map(([who, amount]) => authorized(at(who), amount)),
          houseFee,
          expenses: expenses.map((expense, index) => {
            const sharedBy = ids.filter((_, bit) => (expense.sharers >> bit) & 1);
            return {
              id: `g${String(index)}`,
              amount: expense.amount,
              paidBy:
                expense.payer === undefined
                  ? { kind: 'bank' }
                  : { kind: 'player', playerId: at(expense.payer) },
              method: 'cash',
              sharedBy: sharedBy.length > 0 ? sharedBy : [ids[0]!],
            };
          }),
          outcome: {
            kind: 'cash_game',
            chipsSold: 0,
            finalChips: new Map(ids.map((id, index) => [id, chips[index]!])),
          },
        };
        const settlement = unwrap(settle(input));
        const sum = (pick: (p: Settlement['players'][number]) => number) =>
          settlement.players.reduce((acc, p) => acc + pick(p), 0);
        expect(sum((p) => p.prize)).toBe(settlement.pot);
        expect(sum((p) => p.result) + settlement.houseFee).toBe(0);
        expect(sum((p) => p.expenseShare)).toBe(settlement.totalExpenses);
        expect(settlement.totalIn).toBe(
          settlement.houseFee + settlement.bankPaidExpenses + sum((p) => p.net),
        );
      }),
    );
  });
});
