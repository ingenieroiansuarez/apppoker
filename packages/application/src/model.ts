import type {
  BlindLevel,
  ClockStatus,
  ExpensePayer,
  PaymentMethod,
  PayoutRecipient,
  Pesos,
  SessionStatus,
  Transaction,
} from '@poker/core';

/**
 * Entidades que se guardan. Los nombres de campo son los del código; la interfaz los muestra en español.
 * Todas las fechas son milisegundos UTC y todos los ids son UUIDv7 (docs/07, DT-005 y DT-006).
 */

/** PIN guardado: nunca el PIN en claro (docs/02, "Seguridad"). */
export interface PinHash {
  readonly algorithm: 'pbkdf2-sha256';
  readonly iterations: number;
  readonly saltHex: string;
  readonly hashHex: string;
}

export interface PinLock {
  readonly pin: PinHash | null;
  readonly failedAttempts: number;
  readonly lockedUntil: number | null;
}

export interface BankAccounts {
  readonly nequi: string | null;
  readonly daviplata: string | null;
  readonly bank: string | null;
}

export interface Settings {
  readonly houseName: string;
  readonly defaultHouseFee: Pesos;
  /** Pesos por ficha en mesa libre (docs/06 #6: 1 ficha = $10). */
  readonly defaultChipValue: Pesos;
  readonly accounts: BankAccounts;
  readonly banker: PinLock;
}

export const DEFAULT_SETTINGS: Settings = {
  houseName: 'La casa',
  defaultHouseFee: 100_000,
  defaultChipValue: 10,
  accounts: { nequi: null, daviplata: null, bank: null },
  banker: { pin: null, failedAttempts: 0, lockedUntil: null },
};

export interface Player extends PinLock {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
  readonly active: boolean;
  readonly createdAt: number;
  /**
   * Jugador por número de una mesa sencilla: existe solo en esa partida y no entra a la lista del
   * grupo ni al ranking (docs/03, "Mesa sencilla"). null para los jugadores del grupo.
   */
  readonly sessionId: string | null;
}

export type SessionType =
  'cash_game' | 'tournament_freezeout' | 'tournament_rebuy' | 'tournament_rebuy_addon';

export interface Purchase {
  readonly amount: Pesos;
  readonly chips: number;
}

export interface Session {
  readonly id: string;
  readonly type: SessionType;
  readonly status: SessionStatus;
  readonly houseFee: Pesos;
  readonly buyIn: Purchase;
  /** Recarga en mesa libre, recompra en torneo; null si no aplica. */
  readonly rebuy: Purchase | null;
  readonly addOn: Purchase | null;
  /** % de premios en puntos básicos (solo torneos). */
  readonly payoutBps: readonly number[];
  readonly createdAt: number;
  readonly settlingAt: number | null;
  readonly closedAt: number | null;
  readonly ledgerHash: string | null;
  /** Mesa sencilla: jugadores por número y movimientos sin foto ni PIN (docs/03). */
  readonly simple: boolean;
}

export interface SessionPlayer {
  readonly sessionId: string;
  readonly playerId: string;
  /** Orden de asiento: clave de desempate (docs/03 v2). */
  readonly seat: number;
  readonly joinedAt: number;
  readonly leftAt: number | null;
  readonly finalChips: number | null;
  readonly place: number | null;
}

export interface SessionTransaction extends Transaction {
  readonly sessionId: string;
}

export interface Expense {
  readonly id: string;
  readonly sessionId: string;
  readonly description: string;
  readonly amount: Pesos;
  readonly paidBy: ExpensePayer;
  readonly method: PaymentMethod;
  readonly photoSha256: string | null;
  readonly createdAt: number;
  readonly sharedBy: readonly string[];
}

export interface Payout {
  readonly id: string;
  readonly sessionId: string;
  readonly to: PayoutRecipient;
  /** Positivo: la banca paga. Negativo: el jugador le paga a la banca. */
  readonly amount: Pesos;
  readonly method: PaymentMethod | null;
  readonly photoSha256: string | null;
  readonly paidAt: number | null;
}

export interface Debt {
  readonly id: string;
  readonly playerId: string;
  /** Mismo signo que `Payout.amount`. */
  readonly amount: Pesos;
  readonly originSessionId: string;
  readonly createdAt: number;
}

/** Pago de una deuda: solo inserción (docs/02, "Integridad"). */
export interface DebtPayment {
  readonly id: string;
  readonly debtId: string;
  /** Partida en la que se pagó, para el cuadre de esa noche; null si fue fuera de una partida. */
  readonly sessionId: string | null;
  readonly amount: Pesos;
  readonly method: PaymentMethod;
  readonly paidAt: number;
}

export type Actor =
  { readonly kind: 'banker' } | { readonly kind: 'player'; readonly playerId: string };

export interface AuditEntry {
  readonly id: string;
  readonly at: number;
  readonly actor: Actor;
  /** Por ejemplo `transaction.authorize`. */
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly before: unknown;
  readonly after: unknown;
}

/**
 * Reloj de ciegas de una partida (docs/03, "Reglas formales del reloj"). Se guarda el ancla, no el
 * nivel actual: el nivel se deriva con `viewClock` de `core`.
 */
export interface SessionClock {
  readonly sessionId: string;
  readonly levels: readonly BlindLevel[];
  readonly status: ClockStatus;
  readonly anchorLevel: number;
  readonly anchorStartedAt: number;
  readonly pausedAt: number | null;
  /** Aviso previo antes de cada cambio de nivel; 0 = sin aviso. */
  readonly warningSeconds: number;
  readonly updatedAt: number;
}
