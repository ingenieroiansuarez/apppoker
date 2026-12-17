import {
  DEFAULT_SETTINGS,
  type AuditEntry,
  type Debt,
  type DebtPayment,
  type Expense,
  type Payout,
  type PinHash,
  type Player,
  type Session,
  type SessionClock,
  type SessionPlayer,
  type SessionTransaction,
  type Settings,
} from '../model';
import type {
  Clock,
  Dependencies,
  IdGenerator,
  PinHasher,
  Repositories,
  UnitOfWork,
} from '../ports';

declare global {
  /**
   * Existe en Node 22 y en el WebView de Android, pero no está en `lib: ES2022`. Se declara aquí para no
   * traer los tipos de DOM ni de Node a paquetes que no los usan.
   */
  function structuredClone<T>(value: T): T;
}

/**
 * Adaptadores en memoria para probar los casos de uso sin SQLite. `InMemoryUnitOfWork` deshace todo si
 * el trabajo lanza, igual que una transacción real. `storage-sqlite` cumple el mismo contrato.
 */

interface State {
  settings: Settings | null;
  players: Map<string, Player>;
  sessions: Map<string, Session>;
  sessionPlayers: SessionPlayer[];
  transactions: Map<string, SessionTransaction>;
  expenses: Expense[];
  payouts: Map<string, Payout>;
  debts: Map<string, Debt>;
  debtPayments: DebtPayment[];
  clocks: Map<string, SessionClock>;
  audit: AuditEntry[];
}

const emptyState = (): State => ({
  settings: null,
  players: new Map(),
  sessions: new Map(),
  sessionPlayers: [],
  transactions: new Map(),
  expenses: [],
  payouts: new Map(),
  debts: new Map(),
  debtPayments: [],
  clocks: new Map(),
  audit: [],
});

const copy = <T>(value: T): T => structuredClone(value);

function requireAbsent<T>(map: Map<string, T>, id: string): void {
  if (map.has(id)) throw new Error(`Id repetido: ${id}`);
}

function requirePresent<T>(map: Map<string, T>, id: string): void {
  if (!map.has(id)) throw new Error(`No existe: ${id}`);
}

function repositoriesFor(state: State): Repositories {
  const keyed = <T extends { id: string }>(map: Map<string, T>) => ({
    get: (id: string) => Promise.resolve(copy(map.get(id) ?? null)),
    insert: (item: T) => {
      requireAbsent(map, item.id);
      map.set(item.id, copy(item));
      return Promise.resolve();
    },
    update: (item: T) => {
      requirePresent(map, item.id);
      map.set(item.id, copy(item));
      return Promise.resolve();
    },
  });
  const bySession = <T extends { sessionId: string | null }>(
    items: Iterable<T>,
    sessionId: string,
  ) => Promise.resolve(copy([...items].filter((item) => item.sessionId === sessionId)));

  return {
    settings: {
      get: () => Promise.resolve(copy(state.settings ?? DEFAULT_SETTINGS)),
      save: (settings) => {
        state.settings = copy(settings);
        return Promise.resolve();
      },
    },
    players: {
      ...keyed(state.players),
      list: () => Promise.resolve(copy([...state.players.values()])),
    },
    sessions: {
      ...keyed(state.sessions),
      list: () => Promise.resolve(copy([...state.sessions.values()])),
    },
    sessionPlayers: {
      listBySession: (sessionId) =>
        Promise.resolve(
          copy(state.sessionPlayers.filter((sp) => sp.sessionId === sessionId)).sort(
            (a, b) => a.seat - b.seat,
          ),
        ),
      insert: (sp) => {
        state.sessionPlayers.push(copy(sp));
        return Promise.resolve();
      },
      update: (sp) => {
        const index = state.sessionPlayers.findIndex(
          (row) => row.sessionId === sp.sessionId && row.playerId === sp.playerId,
        );
        if (index < 0) throw new Error(`No existe: ${sp.sessionId}/${sp.playerId}`);
        state.sessionPlayers[index] = copy(sp);
        return Promise.resolve();
      },
    },
    transactions: {
      ...keyed(state.transactions),
      listBySession: (sessionId) => bySession(state.transactions.values(), sessionId),
      listByPlayer: (playerId) =>
        Promise.resolve(
          copy([...state.transactions.values()].filter((t) => t.playerId === playerId)),
        ),
      listByPhoto: (photo) =>
        Promise.resolve(
          copy([...state.transactions.values()].filter((t) => t.photoSha256 === photo)),
        ),
    },
    expenses: {
      listBySession: (sessionId) => bySession(state.expenses, sessionId),
      insert: (expense) => {
        state.expenses.push(copy(expense));
        return Promise.resolve();
      },
    },
    payouts: {
      ...keyed(state.payouts),
      listBySession: (sessionId) => bySession(state.payouts.values(), sessionId),
    },
    debts: {
      get: (id) => Promise.resolve(copy(state.debts.get(id) ?? null)),
      list: () => Promise.resolve(copy([...state.debts.values()])),
      insert: (debt) => {
        requireAbsent(state.debts, debt.id);
        state.debts.set(debt.id, copy(debt));
        return Promise.resolve();
      },
    },
    debtPayments: {
      listByDebt: (debtId) =>
        Promise.resolve(copy(state.debtPayments.filter((p) => p.debtId === debtId))),
      listBySession: (sessionId) => bySession(state.debtPayments, sessionId),
      insert: (payment) => {
        state.debtPayments.push(copy(payment));
        return Promise.resolve();
      },
    },
    clocks: {
      get: (sessionId) => Promise.resolve(copy(state.clocks.get(sessionId) ?? null)),
      save: (clock) => {
        state.clocks.set(clock.sessionId, copy(clock));
        return Promise.resolve();
      },
    },
    audit: {
      append: (entry) => {
        state.audit.push(copy(entry));
        return Promise.resolve();
      },
      list: () => Promise.resolve(copy(state.audit)),
    },
  };
}

export class InMemoryUnitOfWork implements UnitOfWork {
  private state = emptyState();
  private queue: Promise<unknown> = Promise.resolve();

  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      const draft = copy(this.state);
      const result = await work(repositoriesFor(draft));
      this.state = draft;
      return result;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}

export class FakeClock implements Clock {
  constructor(private current = 1_765_000_000_000) {}

  now(): number {
    return this.current;
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

/** Ids deterministas y legibles en las pruebas. */
export class SequentialIds implements IdGenerator {
  private counter = 0;

  next(): string {
    this.counter += 1;
    return `id-${String(this.counter).padStart(4, '0')}`;
  }
}

/** Hash de PIN trivial para pruebas rápidas. La app usa `Pbkdf2PinHasher`. */
export class FakePinHasher implements PinHasher {
  hash(pin: string): Promise<PinHash> {
    return Promise.resolve({
      algorithm: 'pbkdf2-sha256',
      iterations: 1,
      saltHex: '00',
      hashHex: pin,
    });
  }

  verify(pin: string, stored: PinHash): Promise<boolean> {
    return Promise.resolve(stored.hashHex === pin);
  }
}

export interface TestDependencies extends Dependencies {
  readonly uow: UnitOfWork;
  readonly clock: FakeClock;
}

export function createTestDependencies(
  uow: UnitOfWork = new InMemoryUnitOfWork(),
): TestDependencies {
  return { uow, clock: new FakeClock(), ids: new SequentialIds(), pins: new FakePinHasher() };
}
