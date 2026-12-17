import { allocateLargestRemainder, splitEvenly } from './allocate';
import { domainError, type DomainError } from './errors';
import { expectDefined } from './invariant';
import type { PaymentMethod, Pesos } from './money';
import { err, ok, type Result } from './result';
import { countsTowardPot, type Transaction } from './transaction';

/** Puntos básicos que equivalen a 100 % (docs/03 v2, regla 2). */
export const FULL_PERCENT_BPS = 10_000;

export interface SettlementPlayer {
  readonly id: string;
  /** Orden de asiento: clave estable de desempate (docs/03 v2). */
  readonly seat: number;
}

export type ExpensePayer =
  { readonly kind: 'bank' } | { readonly kind: 'player'; readonly playerId: string };

export interface SettlementExpense {
  readonly id: string;
  readonly amount: Pesos;
  readonly paidBy: ExpensePayer;
  readonly method: PaymentMethod;
  /** Jugadores que comparten el gasto (docs/03 v2, regla 3). */
  readonly sharedBy: readonly string[];
}

export type SettlementOutcome =
  | {
      readonly kind: 'cash_game';
      /** Fichas vendidas, solo para el aviso de fichas que no cuadran. */
      readonly chipsSold: number;
      readonly finalChips: ReadonlyMap<string, number>;
    }
  | {
      readonly kind: 'tournament';
      /** % de cada puesto pagado, en puntos básicos; el índice 0 es el 1.º puesto. */
      readonly payoutBps: readonly number[];
      /** Puesto (1, 2, …) de cada jugador que cobra. */
      readonly places: ReadonlyMap<string, number>;
    };

export interface SettlementInput {
  readonly players: readonly SettlementPlayer[];
  readonly transactions: readonly Transaction[];
  readonly houseFee: Pesos;
  readonly expenses: readonly SettlementExpense[];
  readonly outcome: SettlementOutcome;
}

export interface PlayerSettlement {
  readonly playerId: string;
  /** Lo que puso (movimientos autorizados). */
  readonly paidIn: Pesos;
  readonly prize: Pesos;
  readonly expenseShare: Pesos;
  /** Lo que pagó de su bolsillo en gastos; la banca se lo devuelve. */
  readonly reimbursement: Pesos;
  /** Positivo: la banca le paga. Negativo: él le paga a la banca (docs/03, regla 4). */
  readonly net: Pesos;
  /** Para el ranking: premio − lo que puso; sin gastos (docs/03, regla 5). */
  readonly result: Pesos;
}

export type SettlementWarning =
  | { readonly code: 'HOUSE_FEE_CAPPED'; readonly requested: Pesos; readonly applied: Pesos }
  | { readonly code: 'CHIP_COUNT_MISMATCH'; readonly counted: number; readonly sold: number };

export interface Settlement {
  readonly totalIn: Pesos;
  readonly houseFee: Pesos;
  readonly pot: Pesos;
  readonly totalExpenses: Pesos;
  readonly bankPaidExpenses: Pesos;
  /** En orden de asiento. */
  readonly players: readonly PlayerSettlement[];
  readonly warnings: readonly SettlementWarning[];
}

type Check<T> = Result<T, DomainError>;

const isNonNegativeInt = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/**
 * Liquidación de una partida (docs/03, reglas 1–7). Función pura: mismos datos, mismo resultado.
 * Devuelve error si los datos de negocio no permiten liquidar; lanza si se rompe el cuadre (regla 7),
 * porque eso solo puede ser un error de programación.
 */
export function settle(input: SettlementInput): Check<Settlement> {
  const players = validatePlayers(input.players);
  if (!players.ok) return players;
  const seated = players.value;
  const known = new Set(seated.map((player) => player.id));

  if (!isNonNegativeInt(input.houseFee)) {
    return err(domainError('INVALID_AMOUNT', { field: 'houseFee' }));
  }

  const paidIn = new Map<string, number>(seated.map((player) => [player.id, 0]));
  for (const tx of input.transactions.filter(countsTowardPot)) {
    const current = paidIn.get(tx.playerId);
    if (current === undefined) {
      return err(domainError('UNKNOWN_PLAYER', { playerId: tx.playerId, transactionId: tx.id }));
    }
    paidIn.set(tx.playerId, current + tx.amount);
  }
  const totalIn = [...paidIn.values()].reduce((acc, value) => acc + value, 0);

  const warnings: SettlementWarning[] = [];
  const houseFee = Math.min(input.houseFee, totalIn);
  if (houseFee < input.houseFee) {
    warnings.push({ code: 'HOUSE_FEE_CAPPED', requested: input.houseFee, applied: houseFee });
  }
  const pot = totalIn - houseFee;

  const prizes =
    input.outcome.kind === 'cash_game'
      ? cashGamePrizes(seated, known, pot, input.outcome, warnings)
      : tournamentPrizes(seated, known, pot, input.outcome);
  if (!prizes.ok) return prizes;

  const expenses = expenseShares(seated, known, input.expenses);
  if (!expenses.ok) return expenses;

  const playerSettlements = seated.map((player): PlayerSettlement => {
    const prize = prizes.value.get(player.id) ?? 0;
    const expenseShare = expenses.value.shares.get(player.id) ?? 0;
    const reimbursement = expenses.value.reimbursements.get(player.id) ?? 0;
    const contributed = expectDefined(paidIn.get(player.id), 'aporte del jugador');
    return {
      playerId: player.id,
      paidIn: contributed,
      prize,
      expenseShare,
      reimbursement,
      net: prize - expenseShare + reimbursement,
      result: prize - contributed,
    };
  });

  const settlement: Settlement = {
    totalIn,
    houseFee,
    pot,
    totalExpenses: expenses.value.total,
    bankPaidExpenses: expenses.value.bankPaid,
    players: playerSettlements,
    warnings,
  };
  assertBalanced(settlement);
  return ok(settlement);
}

/**
 * Regla 7: Entró = cuota de la casa + gastos pagados por la banca + suma de los netos.
 * Exportada para probarla de forma aislada.
 */
export function assertBalanced(settlement: Settlement): void {
  const netSum = settlement.players.reduce((acc, player) => acc + player.net, 0);
  const expected = settlement.houseFee + settlement.bankPaidExpenses + netSum;
  if (settlement.totalIn !== expected) {
    throw new Error(
      `La liquidación no cuadra: entró ${String(settlement.totalIn)}, ` +
        `casa + gastos de la banca + netos = ${String(expected)}`,
    );
  }
}

function validatePlayers(players: readonly SettlementPlayer[]): Check<SettlementPlayer[]> {
  if (players.length === 0) return err(domainError('NO_PLAYERS'));
  const ids = new Set<string>();
  const seats = new Set<number>();
  for (const player of players) {
    if (ids.has(player.id)) return err(domainError('DUPLICATE_PLAYER', { playerId: player.id }));
    if (seats.has(player.seat)) return err(domainError('DUPLICATE_PLAYER', { seat: player.seat }));
    ids.add(player.id);
    seats.add(player.seat);
  }
  return ok([...players].sort((a, b) => a.seat - b.seat));
}

function cashGamePrizes(
  seated: readonly SettlementPlayer[],
  known: ReadonlySet<string>,
  pot: Pesos,
  outcome: Extract<SettlementOutcome, { kind: 'cash_game' }>,
  warnings: SettlementWarning[],
): Check<Map<string, Pesos>> {
  for (const playerId of outcome.finalChips.keys()) {
    if (!known.has(playerId)) return err(domainError('UNKNOWN_PLAYER', { playerId }));
  }
  const chips: number[] = [];
  for (const player of seated) {
    const count = outcome.finalChips.get(player.id);
    if (count === undefined) {
      return err(domainError('MISSING_FINAL_CHIPS', { playerId: player.id }));
    }
    if (!isNonNegativeInt(count)) {
      return err(domainError('INVALID_AMOUNT', { field: 'finalChips', playerId: player.id }));
    }
    chips.push(count);
  }
  const counted = chips.reduce((acc, value) => acc + value, 0);
  if (counted === 0) return err(domainError('ZERO_FINAL_CHIPS'));
  if (counted !== outcome.chipsSold) {
    warnings.push({ code: 'CHIP_COUNT_MISMATCH', counted, sold: outcome.chipsSold });
  }
  const amounts = allocateLargestRemainder(pot, chips);
  return ok(
    new Map(seated.map((player, index) => [player.id, expectDefined(amounts[index], 'premio')])),
  );
}

function tournamentPrizes(
  seated: readonly SettlementPlayer[],
  known: ReadonlySet<string>,
  pot: Pesos,
  outcome: Extract<SettlementOutcome, { kind: 'tournament' }>,
): Check<Map<string, Pesos>> {
  const { payoutBps, places } = outcome;
  if (payoutBps.length === 0 || payoutBps.some((bps) => !Number.isSafeInteger(bps) || bps <= 0)) {
    return err(domainError('INVALID_AMOUNT', { field: 'payoutBps' }));
  }
  const bpsSum = payoutBps.reduce((acc, bps) => acc + bps, 0);
  if (bpsSum !== FULL_PERCENT_BPS) {
    return err(domainError('PAYOUT_PERCENTAGES_NOT_100', { sumBps: bpsSum }));
  }
  if (payoutBps.length > seated.length) {
    return err(
      domainError('TOO_MANY_PAID_PLACES', { paidPlaces: payoutBps.length, players: seated.length }),
    );
  }

  const playerByPlace = new Map<number, string>();
  for (const [playerId, place] of places) {
    if (!known.has(playerId)) return err(domainError('UNKNOWN_PLAYER', { playerId }));
    if (!Number.isSafeInteger(place) || place < 1 || place > payoutBps.length) {
      return err(domainError('PLACE_OUT_OF_RANGE', { playerId, place }));
    }
    if (playerByPlace.has(place)) return err(domainError('PLACE_DUPLICATED', { place }));
    playerByPlace.set(place, playerId);
  }

  // El mejor puesto aparece primero, así gana los desempates del redondeo (docs/03 v2, regla 6).
  const amounts = allocateLargestRemainder(pot, payoutBps);
  const prizes = new Map<string, Pesos>();
  for (let place = 1; place <= payoutBps.length; place += 1) {
    const playerId = playerByPlace.get(place);
    if (playerId === undefined) return err(domainError('PLACE_MISSING', { place }));
    prizes.set(playerId, expectDefined(amounts[place - 1], 'premio del puesto'));
  }
  return ok(prizes);
}

interface ExpenseTotals {
  readonly shares: Map<string, Pesos>;
  readonly reimbursements: Map<string, Pesos>;
  readonly total: Pesos;
  readonly bankPaid: Pesos;
}

function expenseShares(
  seated: readonly SettlementPlayer[],
  known: ReadonlySet<string>,
  expenses: readonly SettlementExpense[],
): Check<ExpenseTotals> {
  const seatOf = new Map(seated.map((player) => [player.id, player.seat]));
  const shares = new Map<string, Pesos>();
  const reimbursements = new Map<string, Pesos>();
  let total = 0;
  let bankPaid = 0;

  for (const expense of expenses) {
    if (!Number.isSafeInteger(expense.amount) || expense.amount <= 0) {
      return err(domainError('INVALID_AMOUNT', { field: 'expense', expenseId: expense.id }));
    }
    if (expense.sharedBy.length === 0) {
      return err(domainError('EXPENSE_WITHOUT_SHARERS', { expenseId: expense.id }));
    }
    if (new Set(expense.sharedBy).size !== expense.sharedBy.length) {
      return err(domainError('DUPLICATE_PLAYER', { expenseId: expense.id }));
    }
    const unknownSharer = expense.sharedBy.find((playerId) => !known.has(playerId));
    if (unknownSharer !== undefined) {
      return err(domainError('UNKNOWN_PLAYER', { playerId: unknownSharer, expenseId: expense.id }));
    }
    if (expense.paidBy.kind === 'player' && !known.has(expense.paidBy.playerId)) {
      return err(
        domainError('UNKNOWN_PLAYER', { playerId: expense.paidBy.playerId, expenseId: expense.id }),
      );
    }

    // Desempate por orden de asiento (docs/03 v2, regla 6).
    const seat = (playerId: string): number => expectDefined(seatOf.get(playerId), 'asiento');
    const sharers = [...expense.sharedBy].sort((a, b) => seat(a) - seat(b));
    const parts = splitEvenly(expense.amount, sharers.length);
    sharers.forEach((playerId, index) => {
      shares.set(playerId, (shares.get(playerId) ?? 0) + expectDefined(parts[index], 'parte'));
    });

    total += expense.amount;
    if (expense.paidBy.kind === 'bank') {
      bankPaid += expense.amount;
    } else {
      const payer = expense.paidBy.playerId;
      reimbursements.set(payer, (reimbursements.get(payer) ?? 0) + expense.amount);
    }
  }
  return ok({ shares, reimbursements, total, bankPaid });
}
