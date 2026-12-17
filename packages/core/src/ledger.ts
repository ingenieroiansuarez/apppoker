import { canonicalize, type CanonicalValue } from './canonical-json';
import { compareText } from './compare';
import { sha256HexOfText } from './hash';
import type { PaymentMethod, Pesos } from './money';
import type { ExpensePayer } from './settlement';
import { transactionStatus, type Transaction } from './transaction';

/**
 * Huella de una partida cerrada, formato versión 1 (docs/07, DT-006). **Congelado:** cualquier cambio
 * en lo que se incluye o en cómo se escribe exige una versión 2 y conservar esta función para verificar
 * partidas viejas. La prueba con vector fijo en `ledger.test.ts` protege el formato.
 */
export const LEDGER_FORMAT_VERSION = 1;

export interface LedgerPurchase {
  readonly amount: Pesos;
  readonly chips: number;
}

export interface LedgerSession {
  readonly id: string;
  readonly type: string;
  readonly houseFee: Pesos;
  readonly buyIn: LedgerPurchase;
  readonly rebuy: LedgerPurchase | null;
  readonly addOn: LedgerPurchase | null;
  readonly payoutBps: readonly number[];
  readonly createdAt: number;
  readonly closedAt: number;
}

export interface LedgerPlayer {
  readonly id: string;
  readonly seat: number;
  readonly finalChips: number | null;
  readonly place: number | null;
  readonly leftAt: number | null;
}

export interface LedgerExpense {
  readonly id: string;
  readonly description: string;
  readonly amount: Pesos;
  readonly paidBy: ExpensePayer;
  readonly method: PaymentMethod;
  readonly photoSha256: string | null;
  readonly createdAt: number;
  readonly sharedBy: readonly string[];
}

export type PayoutRecipient =
  { readonly kind: 'house' } | { readonly kind: 'player'; readonly playerId: string };

export interface LedgerPayout {
  readonly id: string;
  readonly to: PayoutRecipient;
  readonly amount: Pesos;
  readonly method: PaymentMethod | null;
  readonly paidAt: number | null;
}

export interface LedgerDebt {
  readonly id: string;
  readonly playerId: string;
  readonly amount: Pesos;
}

export interface LedgerInput {
  readonly session: LedgerSession;
  readonly players: readonly LedgerPlayer[];
  readonly transactions: readonly Transaction[];
  readonly expenses: readonly LedgerExpense[];
  readonly payouts: readonly LedgerPayout[];
  readonly debts: readonly LedgerDebt[];
}

/** Fecha ISO 8601 UTC con milisegundos, a partir de milisegundos. */
export function toIsoUtc(ms: number): string {
  if (!Number.isSafeInteger(ms)) throw new RangeError(`Fecha inválida: ${String(ms)}`);
  return new Date(ms).toISOString();
}

const isoOrNull = (ms: number | null): string | null => (ms === null ? null : toIsoUtc(ms));

const byCreatedThenId = <T extends { createdAt: number; id: string }>(a: T, b: T): number =>
  a.createdAt - b.createdAt || compareText(a.id, b.id);

const purchase = (value: LedgerPurchase | null): CanonicalValue =>
  value === null ? null : { amount: value.amount, chips: value.chips };

const payer = (value: ExpensePayer): CanonicalValue =>
  value.kind === 'bank' ? { kind: 'bank' } : { kind: 'player', playerId: value.playerId };

const recipient = (value: PayoutRecipient): CanonicalValue =>
  value.kind === 'house' ? { kind: 'house' } : { kind: 'player', playerId: value.playerId };

/** Documento canónico de la partida. El orden de entrada de las listas no importa. */
export function buildLedgerDocument(input: LedgerInput): CanonicalValue {
  const { session } = input;
  return {
    v: LEDGER_FORMAT_VERSION,
    session: {
      id: session.id,
      type: session.type,
      houseFee: session.houseFee,
      buyIn: purchase(session.buyIn),
      rebuy: purchase(session.rebuy),
      addOn: purchase(session.addOn),
      payoutBps: [...session.payoutBps],
      createdAt: toIsoUtc(session.createdAt),
      closedAt: toIsoUtc(session.closedAt),
    },
    players: [...input.players]
      .sort((a, b) => a.seat - b.seat)
      .map((player) => ({
        id: player.id,
        seat: player.seat,
        finalChips: player.finalChips,
        place: player.place,
        leftAt: isoOrNull(player.leftAt),
      })),
    transactions: [...input.transactions].sort(byCreatedThenId).map((tx) => ({
      id: tx.id,
      playerId: tx.playerId,
      kind: tx.kind,
      amount: tx.amount,
      chips: tx.chips,
      method: tx.method,
      photoSha256: tx.photoSha256,
      status: transactionStatus(tx),
      createdAt: toIsoUtc(tx.createdAt),
      confirmedAt: isoOrNull(tx.confirmedAt),
      authorizedAt: isoOrNull(tx.authorizedAt),
      rejectedAt: isoOrNull(tx.rejectedAt),
      voidedAt: isoOrNull(tx.voidedAt),
      reason: tx.reason,
    })),
    expenses: [...input.expenses].sort(byCreatedThenId).map((expense) => ({
      id: expense.id,
      description: expense.description,
      amount: expense.amount,
      paidBy: payer(expense.paidBy),
      method: expense.method,
      photoSha256: expense.photoSha256,
      createdAt: toIsoUtc(expense.createdAt),
      sharedBy: [...expense.sharedBy].sort(compareText),
    })),
    payouts: [...input.payouts]
      .sort((a, b) => compareText(a.id, b.id))
      .map((payout) => ({
        id: payout.id,
        to: recipient(payout.to),
        amount: payout.amount,
        method: payout.method,
        paidAt: isoOrNull(payout.paidAt),
      })),
    debts: [...input.debts]
      .sort((a, b) => compareText(a.id, b.id))
      .map((debt) => ({ id: debt.id, playerId: debt.playerId, amount: debt.amount })),
  };
}

/** Huella SHA-256 (hex) de una partida cerrada. */
export function ledgerHash(input: LedgerInput): string {
  return sha256HexOfText(canonicalize(buildLedgerDocument(input)));
}
