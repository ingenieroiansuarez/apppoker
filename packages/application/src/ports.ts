import type {
  AuditEntry,
  Debt,
  DebtPayment,
  Expense,
  Payout,
  PinHash,
  Player,
  Session,
  SessionClock,
  SessionPlayer,
  SessionTransaction,
  Settings,
} from './model';

/**
 * Puertos: lo que los casos de uso necesitan del mundo exterior (docs/07, DT-002). Los implementan
 * `storage-sqlite` (repositorios) y `apps/app` (hora, ids, plataforma). Las pruebas usan los de
 * `testing/`.
 */

export interface Clock {
  now(): number;
}

export interface IdGenerator {
  /** UUIDv7. */
  next(): string;
}

export interface PinHasher {
  hash(pin: string): Promise<PinHash>;
  verify(pin: string, stored: PinHash): Promise<boolean>;
}

export interface SettingsRepository {
  /** Devuelve la configuración guardada, o la de fábrica si no hay. */
  get(): Promise<Settings>;
  save(settings: Settings): Promise<void>;
}

export interface PlayerRepository {
  get(id: string): Promise<Player | null>;
  list(): Promise<Player[]>;
  insert(player: Player): Promise<void>;
  update(player: Player): Promise<void>;
}

export interface SessionRepository {
  get(id: string): Promise<Session | null>;
  list(): Promise<Session[]>;
  insert(session: Session): Promise<void>;
  update(session: Session): Promise<void>;
}

export interface SessionPlayerRepository {
  /** En orden de asiento. */
  listBySession(sessionId: string): Promise<SessionPlayer[]>;
  insert(sessionPlayer: SessionPlayer): Promise<void>;
  update(sessionPlayer: SessionPlayer): Promise<void>;
}

export interface TransactionRepository {
  get(id: string): Promise<SessionTransaction | null>;
  /** En orden de creación. */
  listBySession(sessionId: string): Promise<SessionTransaction[]>;
  /** Los de un jugador en todas las partidas, en orden de creación (BLOQUEADO es en todas). */
  listByPlayer(playerId: string): Promise<SessionTransaction[]>;
  /** Los que tienen esta foto (una foto es el comprobante de un solo movimiento). */
  listByPhoto(photoSha256: string): Promise<SessionTransaction[]>;
  insert(transaction: SessionTransaction): Promise<void>;
  update(transaction: SessionTransaction): Promise<void>;
}

export interface ExpenseRepository {
  listBySession(sessionId: string): Promise<Expense[]>;
  insert(expense: Expense): Promise<void>;
}

export interface PayoutRepository {
  get(id: string): Promise<Payout | null>;
  listBySession(sessionId: string): Promise<Payout[]>;
  insert(payout: Payout): Promise<void>;
  update(payout: Payout): Promise<void>;
}

export interface DebtRepository {
  get(id: string): Promise<Debt | null>;
  list(): Promise<Debt[]>;
  insert(debt: Debt): Promise<void>;
}

export interface DebtPaymentRepository {
  listByDebt(debtId: string): Promise<DebtPayment[]>;
  listBySession(sessionId: string): Promise<DebtPayment[]>;
  insert(payment: DebtPayment): Promise<void>;
}

export interface ClockRepository {
  get(sessionId: string): Promise<SessionClock | null>;
  /** Crea o reemplaza el reloj de la partida (hay uno por partida). */
  save(clock: SessionClock): Promise<void>;
}

export interface AuditRepository {
  append(entry: AuditEntry): Promise<void>;
  list(): Promise<AuditEntry[]>;
}

export interface Repositories {
  readonly settings: SettingsRepository;
  readonly players: PlayerRepository;
  readonly sessions: SessionRepository;
  readonly sessionPlayers: SessionPlayerRepository;
  readonly transactions: TransactionRepository;
  readonly expenses: ExpenseRepository;
  readonly payouts: PayoutRepository;
  readonly debts: DebtRepository;
  readonly debtPayments: DebtPaymentRepository;
  readonly clocks: ClockRepository;
  readonly audit: AuditRepository;
}

/**
 * Corre `work` dentro de una transacción: o se guarda todo o nada. Las implementaciones serializan las
 * transacciones (docs/02, "Integridad").
 */
export interface UnitOfWork {
  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}

export interface Dependencies {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly pins: PinHasher;
}
