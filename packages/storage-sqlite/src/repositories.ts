import {
  PAYMENT_METHODS,
  type BlindLevel,
  type PaymentMethod,
  type TransactionKind,
} from '@poker/core';
import {
  DEFAULT_SETTINGS,
  type Actor,
  type AuditEntry,
  type Debt,
  type DebtPayment,
  type Expense,
  type Payout,
  type PinHash,
  type Player,
  type Purchase,
  type Repositories,
  type Session,
  type SessionClock,
  type SessionPlayer,
  type SessionTransaction,
  type SessionType,
  type Settings,
} from '@poker/application';
import type { SqlDriver, SqlRow, SqlValue } from './driver';
import { bool, int, intOrNull, json, oneOf, text, textOrNull } from './row';

const SESSION_TYPES: readonly SessionType[] = [
  'cash_game',
  'tournament_freezeout',
  'tournament_rebuy',
  'tournament_rebuy_addon',
];
const SESSION_STATUSES = ['open', 'settling', 'closed'] as const;
const TRANSACTION_KINDS: readonly TransactionKind[] = ['buy_in', 'rebuy', 'add_on'];

/** Repositorios sobre SQLite. Corren dentro de la transacción que abre `SqliteUnitOfWork`. */
export function sqliteRepositories(db: SqlDriver): Repositories {
  const one = async <T>(sql: string, params: readonly SqlValue[], map: (row: SqlRow) => T) => {
    const [row] = await db.query(sql, params);
    return row === undefined ? null : map(row);
  };
  const many = async <T>(sql: string, params: readonly SqlValue[], map: (row: SqlRow) => T) =>
    (await db.query(sql, params)).map(map);
  /** `UPDATE` que debe tocar exactamente una fila: si no, es un error de programación. */
  const updateOne = async (sql: string, params: readonly SqlValue[], what: string) => {
    await db.run(sql, params);
    const [row] = await db.query('SELECT changes() AS n');
    if (row?.['n'] !== 1) throw new Error(`No existe: ${what}`);
  };

  return {
    settings: {
      get: async () =>
        (await one('SELECT * FROM settings WHERE id = 1', [], toSettings)) ?? DEFAULT_SETTINGS,
      save: (s) =>
        db.run(
          `INSERT INTO settings (id, house_name, default_house_fee, default_chip_value, nequi_account,
             daviplata_account, bank_account, banker_pin, banker_failed_attempts, banker_locked_until)
           VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             house_name = excluded.house_name, default_house_fee = excluded.default_house_fee,
             default_chip_value = excluded.default_chip_value, nequi_account = excluded.nequi_account,
             daviplata_account = excluded.daviplata_account, bank_account = excluded.bank_account,
             banker_pin = excluded.banker_pin, banker_failed_attempts = excluded.banker_failed_attempts,
             banker_locked_until = excluded.banker_locked_until`,
          [
            s.houseName,
            s.defaultHouseFee,
            s.defaultChipValue,
            s.accounts.nequi,
            s.accounts.daviplata,
            s.accounts.bank,
            pinToText(s.banker.pin),
            s.banker.failedAttempts,
            s.banker.lockedUntil,
          ],
        ),
    },

    players: {
      get: (id) => one('SELECT * FROM players WHERE id = ?', [id], toPlayer),
      list: () => many('SELECT * FROM players ORDER BY rowid', [], toPlayer),
      insert: (p) =>
        db.run(
          `INSERT INTO players (id, name, phone, active, created_at, pin, failed_attempts, locked_until,
             session_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            p.id,
            p.name,
            p.phone,
            p.active ? 1 : 0,
            p.createdAt,
            pinToText(p.pin),
            p.failedAttempts,
            p.lockedUntil,
            p.sessionId,
          ],
        ),
      update: (p) =>
        updateOne(
          `UPDATE players SET name = ?, phone = ?, active = ?, created_at = ?, pin = ?,
             failed_attempts = ?, locked_until = ? WHERE id = ?`,
          [
            p.name,
            p.phone,
            p.active ? 1 : 0,
            p.createdAt,
            pinToText(p.pin),
            p.failedAttempts,
            p.lockedUntil,
            p.id,
          ],
          `player ${p.id}`,
        ),
    },

    sessions: {
      get: (id) => one('SELECT * FROM sessions WHERE id = ?', [id], toSession),
      list: () => many('SELECT * FROM sessions ORDER BY rowid', [], toSession),
      insert: (s) =>
        db.run(
          `INSERT INTO sessions (type, status, house_fee, buy_in_amount, buy_in_chips, rebuy_amount,
             rebuy_chips, add_on_amount, add_on_chips, payout_bps, created_at, settling_at, closed_at,
             ledger_hash, simple, id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sessionParams(s),
        ),
      update: (s) =>
        updateOne(
          `UPDATE sessions SET type = ?, status = ?, house_fee = ?, buy_in_amount = ?, buy_in_chips = ?,
             rebuy_amount = ?, rebuy_chips = ?, add_on_amount = ?, add_on_chips = ?, payout_bps = ?,
             created_at = ?, settling_at = ?, closed_at = ?, ledger_hash = ?, simple = ?
           WHERE id = ?`,
          sessionParams(s),
          `session ${s.id}`,
        ),
    },

    sessionPlayers: {
      listBySession: (sessionId) =>
        many(
          'SELECT * FROM session_players WHERE session_id = ? ORDER BY seat',
          [sessionId],
          toSessionPlayer,
        ),
      insert: (sp) =>
        db.run(
          `INSERT INTO session_players (session_id, player_id, seat, joined_at, left_at, final_chips, place)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [sp.sessionId, sp.playerId, sp.seat, sp.joinedAt, sp.leftAt, sp.finalChips, sp.place],
        ),
      update: (sp) =>
        updateOne(
          `UPDATE session_players SET seat = ?, joined_at = ?, left_at = ?, final_chips = ?, place = ?
           WHERE session_id = ? AND player_id = ?`,
          [sp.seat, sp.joinedAt, sp.leftAt, sp.finalChips, sp.place, sp.sessionId, sp.playerId],
          `${sp.sessionId}/${sp.playerId}`,
        ),
    },

    transactions: {
      get: (id) => one('SELECT * FROM transactions WHERE id = ?', [id], toTransaction),
      listBySession: (sessionId) =>
        many(
          'SELECT * FROM transactions WHERE session_id = ? ORDER BY rowid',
          [sessionId],
          toTransaction,
        ),
      listByPlayer: (playerId) =>
        many(
          'SELECT * FROM transactions WHERE player_id = ? ORDER BY rowid',
          [playerId],
          toTransaction,
        ),
      listByPhoto: (photo) =>
        many(
          'SELECT * FROM transactions WHERE photo_sha256 = ? ORDER BY rowid',
          [photo],
          toTransaction,
        ),
      insert: (t) =>
        db.run(
          `INSERT INTO transactions (session_id, player_id, kind, amount, chips, method, photo_sha256,
             created_at, confirmed_at, authorized_at, rejected_at, voided_at, reason, id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          transactionParams(t),
        ),
      update: (t) =>
        updateOne(
          `UPDATE transactions SET session_id = ?, player_id = ?, kind = ?, amount = ?, chips = ?,
             method = ?, photo_sha256 = ?, created_at = ?, confirmed_at = ?, authorized_at = ?,
             rejected_at = ?, voided_at = ?, reason = ?
           WHERE id = ?`,
          transactionParams(t),
          `transaction ${t.id}`,
        ),
    },

    expenses: {
      listBySession: async (sessionId) => {
        const shares = await db.query(
          `SELECT s.expense_id, s.player_id FROM expense_shares s
           JOIN expenses e ON e.id = s.expense_id
           WHERE e.session_id = ? ORDER BY s.expense_id, s.position`,
          [sessionId],
        );
        const sharedBy = new Map<string, string[]>();
        for (const share of shares) {
          const list = sharedBy.get(text(share, 'expense_id')) ?? [];
          list.push(text(share, 'player_id'));
          sharedBy.set(text(share, 'expense_id'), list);
        }
        return many(
          'SELECT * FROM expenses WHERE session_id = ? ORDER BY rowid',
          [sessionId],
          (row) => toExpense(row, sharedBy.get(text(row, 'id')) ?? []),
        );
      },
      insert: async (e) => {
        await db.run(
          `INSERT INTO expenses (id, session_id, description, amount, paid_by, paid_by_player_id, method,
             photo_sha256, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            e.id,
            e.sessionId,
            e.description,
            e.amount,
            e.paidBy.kind,
            e.paidBy.kind === 'player' ? e.paidBy.playerId : null,
            e.method,
            e.photoSha256,
            e.createdAt,
          ],
        );
        for (const [position, playerId] of e.sharedBy.entries()) {
          await db.run(
            'INSERT INTO expense_shares (expense_id, player_id, position) VALUES (?, ?, ?)',
            [e.id, playerId, position],
          );
        }
      },
    },

    payouts: {
      get: (id) => one('SELECT * FROM payouts WHERE id = ?', [id], toPayout),
      listBySession: (sessionId) =>
        many('SELECT * FROM payouts WHERE session_id = ? ORDER BY rowid', [sessionId], toPayout),
      insert: (p) =>
        db.run(
          `INSERT INTO payouts (session_id, to_kind, to_player_id, amount, method, photo_sha256, paid_at, id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          payoutParams(p),
        ),
      update: (p) =>
        updateOne(
          `UPDATE payouts SET session_id = ?, to_kind = ?, to_player_id = ?, amount = ?, method = ?,
             photo_sha256 = ?, paid_at = ?
           WHERE id = ?`,
          payoutParams(p),
          `payout ${p.id}`,
        ),
    },

    clocks: {
      get: (sessionId) =>
        one('SELECT * FROM session_clocks WHERE session_id = ?', [sessionId], toClock),
      save: (c) =>
        db.run(
          `INSERT INTO session_clocks (levels_json, status, anchor_level, anchor_started_at, paused_at,
             warning_seconds, updated_at, session_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (session_id) DO UPDATE SET
             levels_json = excluded.levels_json, status = excluded.status,
             anchor_level = excluded.anchor_level, anchor_started_at = excluded.anchor_started_at,
             paused_at = excluded.paused_at, warning_seconds = excluded.warning_seconds,
             updated_at = excluded.updated_at`,
          [
            JSON.stringify(c.levels),
            c.status,
            c.anchorLevel,
            c.anchorStartedAt,
            c.pausedAt,
            c.warningSeconds,
            c.updatedAt,
            c.sessionId,
          ],
        ),
    },

    debts: {
      get: (id) => one('SELECT * FROM debts WHERE id = ?', [id], toDebt),
      list: () => many('SELECT * FROM debts ORDER BY rowid', [], toDebt),
      insert: (d) =>
        db.run(
          'INSERT INTO debts (id, player_id, amount, origin_session_id, created_at) VALUES (?, ?, ?, ?, ?)',
          [d.id, d.playerId, d.amount, d.originSessionId, d.createdAt],
        ),
    },

    debtPayments: {
      listByDebt: (debtId) =>
        many(
          'SELECT * FROM debt_payments WHERE debt_id = ? ORDER BY rowid',
          [debtId],
          toDebtPayment,
        ),
      listBySession: (sessionId) =>
        many(
          'SELECT * FROM debt_payments WHERE session_id = ? ORDER BY rowid',
          [sessionId],
          toDebtPayment,
        ),
      insert: (p) =>
        db.run(
          'INSERT INTO debt_payments (id, debt_id, session_id, amount, method, paid_at) VALUES (?, ?, ?, ?, ?, ?)',
          [p.id, p.debtId, p.sessionId, p.amount, p.method, p.paidAt],
        ),
    },

    audit: {
      append: (e) =>
        db.run(
          `INSERT INTO audit_log (id, at, actor_kind, actor_player_id, action, entity_type, entity_id,
             before_json, after_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            e.id,
            e.at,
            e.actor.kind,
            e.actor.kind === 'player' ? e.actor.playerId : null,
            e.action,
            e.entityType,
            e.entityId,
            toJson(e.before),
            toJson(e.after),
          ],
        ),
      list: () => many('SELECT * FROM audit_log ORDER BY rowid', [], toAuditEntry),
    },
  };
}

// --- Conversión de filas ---------------------------------------------------------------------------

const method = (row: SqlRow, name = 'method'): PaymentMethod => oneOf(row, name, PAYMENT_METHODS);

/** `JSON.stringify(undefined)` no es JSON; se guarda como null. */
const toJson = (value: unknown): string => JSON.stringify(value ?? null);

function pinToText(pin: PinHash | null): string | null {
  return pin === null ? null : JSON.stringify(pin);
}

function pinFromRow(row: SqlRow, name: string): PinHash | null {
  if (textOrNull(row, name) === null) return null;
  const value = json(row, name);
  if (
    typeof value !== 'object' ||
    value === null ||
    !('algorithm' in value) ||
    value.algorithm !== 'pbkdf2-sha256' ||
    !('iterations' in value) ||
    typeof value.iterations !== 'number' ||
    !('saltHex' in value) ||
    typeof value.saltHex !== 'string' ||
    !('hashHex' in value) ||
    typeof value.hashHex !== 'string'
  ) {
    throw new TypeError(`${name} no es un PIN guardado válido`);
  }
  return {
    algorithm: value.algorithm,
    iterations: value.iterations,
    saltHex: value.saltHex,
    hashHex: value.hashHex,
  };
}

function toSettings(row: SqlRow): Settings {
  return {
    houseName: text(row, 'house_name'),
    defaultHouseFee: int(row, 'default_house_fee'),
    defaultChipValue: int(row, 'default_chip_value'),
    accounts: {
      nequi: textOrNull(row, 'nequi_account'),
      daviplata: textOrNull(row, 'daviplata_account'),
      bank: textOrNull(row, 'bank_account'),
    },
    banker: {
      pin: pinFromRow(row, 'banker_pin'),
      failedAttempts: int(row, 'banker_failed_attempts'),
      lockedUntil: intOrNull(row, 'banker_locked_until'),
    },
  };
}

function toPlayer(row: SqlRow): Player {
  return {
    id: text(row, 'id'),
    name: text(row, 'name'),
    phone: textOrNull(row, 'phone'),
    active: bool(row, 'active'),
    createdAt: int(row, 'created_at'),
    pin: pinFromRow(row, 'pin'),
    failedAttempts: int(row, 'failed_attempts'),
    lockedUntil: intOrNull(row, 'locked_until'),
    sessionId: textOrNull(row, 'session_id'),
  };
}

function purchase(row: SqlRow, prefix: string): Purchase | null {
  const amount = intOrNull(row, `${prefix}_amount`);
  const chips = intOrNull(row, `${prefix}_chips`);
  return amount === null || chips === null ? null : { amount, chips };
}

function toSession(row: SqlRow): Session {
  const buyIn = purchase(row, 'buy_in');
  if (buyIn === null) throw new TypeError('La partida no tiene entrada');
  const payoutBps = json(row, 'payout_bps');
  if (!Array.isArray(payoutBps) || !payoutBps.every((bps) => Number.isSafeInteger(bps))) {
    throw new TypeError('payout_bps debía ser una lista de enteros');
  }
  return {
    id: text(row, 'id'),
    type: oneOf(row, 'type', SESSION_TYPES),
    status: oneOf(row, 'status', SESSION_STATUSES),
    houseFee: int(row, 'house_fee'),
    buyIn,
    rebuy: purchase(row, 'rebuy'),
    addOn: purchase(row, 'add_on'),
    payoutBps: payoutBps as number[],
    createdAt: int(row, 'created_at'),
    settlingAt: intOrNull(row, 'settling_at'),
    closedAt: intOrNull(row, 'closed_at'),
    ledgerHash: textOrNull(row, 'ledger_hash'),
    simple: bool(row, 'simple'),
  };
}

/** Parámetros en el orden de las columnas; el id va al final (sirve para INSERT y para UPDATE). */
function sessionParams(s: Session): SqlValue[] {
  return [
    s.type,
    s.status,
    s.houseFee,
    s.buyIn.amount,
    s.buyIn.chips,
    s.rebuy?.amount ?? null,
    s.rebuy?.chips ?? null,
    s.addOn?.amount ?? null,
    s.addOn?.chips ?? null,
    JSON.stringify(s.payoutBps),
    s.createdAt,
    s.settlingAt,
    s.closedAt,
    s.ledgerHash,
    s.simple ? 1 : 0,
    s.id,
  ];
}

function toSessionPlayer(row: SqlRow): SessionPlayer {
  return {
    sessionId: text(row, 'session_id'),
    playerId: text(row, 'player_id'),
    seat: int(row, 'seat'),
    joinedAt: int(row, 'joined_at'),
    leftAt: intOrNull(row, 'left_at'),
    finalChips: intOrNull(row, 'final_chips'),
    place: intOrNull(row, 'place'),
  };
}

function toTransaction(row: SqlRow): SessionTransaction {
  return {
    id: text(row, 'id'),
    sessionId: text(row, 'session_id'),
    playerId: text(row, 'player_id'),
    kind: oneOf(row, 'kind', TRANSACTION_KINDS),
    amount: int(row, 'amount'),
    chips: int(row, 'chips'),
    method: method(row),
    photoSha256: textOrNull(row, 'photo_sha256'),
    createdAt: int(row, 'created_at'),
    confirmedAt: intOrNull(row, 'confirmed_at'),
    authorizedAt: intOrNull(row, 'authorized_at'),
    rejectedAt: intOrNull(row, 'rejected_at'),
    voidedAt: intOrNull(row, 'voided_at'),
    reason: textOrNull(row, 'reason'),
  };
}

function transactionParams(t: SessionTransaction): SqlValue[] {
  return [
    t.sessionId,
    t.playerId,
    t.kind,
    t.amount,
    t.chips,
    t.method,
    t.photoSha256,
    t.createdAt,
    t.confirmedAt,
    t.authorizedAt,
    t.rejectedAt,
    t.voidedAt,
    t.reason,
    t.id,
  ];
}

function toExpense(row: SqlRow, sharedBy: readonly string[]): Expense {
  const paidBy = oneOf(row, 'paid_by', ['bank', 'player'] as const);
  return {
    id: text(row, 'id'),
    sessionId: text(row, 'session_id'),
    description: text(row, 'description'),
    amount: int(row, 'amount'),
    paidBy:
      paidBy === 'bank'
        ? { kind: 'bank' }
        : { kind: 'player', playerId: text(row, 'paid_by_player_id') },
    method: method(row),
    photoSha256: textOrNull(row, 'photo_sha256'),
    createdAt: int(row, 'created_at'),
    sharedBy,
  };
}

function toPayout(row: SqlRow): Payout {
  const toKind = oneOf(row, 'to_kind', ['house', 'player'] as const);
  return {
    id: text(row, 'id'),
    sessionId: text(row, 'session_id'),
    to:
      toKind === 'house'
        ? { kind: 'house' }
        : { kind: 'player', playerId: text(row, 'to_player_id') },
    amount: int(row, 'amount'),
    method: textOrNull(row, 'method') === null ? null : method(row),
    photoSha256: textOrNull(row, 'photo_sha256'),
    paidAt: intOrNull(row, 'paid_at'),
  };
}

function payoutParams(p: Payout): SqlValue[] {
  return [
    p.sessionId,
    p.to.kind,
    p.to.kind === 'player' ? p.to.playerId : null,
    p.amount,
    p.method,
    p.photoSha256,
    p.paidAt,
    p.id,
  ];
}

function toDebt(row: SqlRow): Debt {
  return {
    id: text(row, 'id'),
    playerId: text(row, 'player_id'),
    amount: int(row, 'amount'),
    originSessionId: text(row, 'origin_session_id'),
    createdAt: int(row, 'created_at'),
  };
}

function toDebtPayment(row: SqlRow): DebtPayment {
  return {
    id: text(row, 'id'),
    debtId: text(row, 'debt_id'),
    sessionId: textOrNull(row, 'session_id'),
    amount: int(row, 'amount'),
    method: method(row),
    paidAt: int(row, 'paid_at'),
  };
}

function toAuditEntry(row: SqlRow): AuditEntry {
  const actor: Actor =
    oneOf(row, 'actor_kind', ['banker', 'player'] as const) === 'banker'
      ? { kind: 'banker' }
      : { kind: 'player', playerId: text(row, 'actor_player_id') };
  return {
    id: text(row, 'id'),
    at: int(row, 'at'),
    actor,
    action: text(row, 'action'),
    entityType: text(row, 'entity_type'),
    entityId: text(row, 'entity_id'),
    before: json(row, 'before_json'),
    after: json(row, 'after_json'),
  };
}

function toClock(row: SqlRow): SessionClock {
  return {
    sessionId: text(row, 'session_id'),
    levels: toLevels(json(row, 'levels_json')),
    status: oneOf(row, 'status', ['idle', 'running', 'paused'] as const),
    anchorLevel: int(row, 'anchor_level'),
    anchorStartedAt: int(row, 'anchor_started_at'),
    pausedAt: intOrNull(row, 'paused_at'),
    warningSeconds: int(row, 'warning_seconds'),
    updatedAt: int(row, 'updated_at'),
  };
}

/** Los niveles vienen de un JSON guardado: se revisa cada campo en vez de confiar en él. */
function toLevels(value: unknown): BlindLevel[] {
  if (!Array.isArray(value)) throw new Error('levels_json no es una lista');
  return value.map((item: unknown) => {
    if (typeof item !== 'object' || item === null) throw new Error('Nivel inválido');
    const level = item as Record<string, unknown>;
    const number = (name: string): number => {
      const field = level[name];
      if (typeof field !== 'number' || !Number.isSafeInteger(field)) {
        throw new Error(`Nivel inválido: ${name}`);
      }
      return field;
    };
    if (typeof level['isBreak'] !== 'boolean') throw new Error('Nivel inválido: isBreak');
    return {
      smallBlind: number('smallBlind'),
      bigBlind: number('bigBlind'),
      ante: number('ante'),
      minutes: number('minutes'),
      isBreak: level['isBreak'],
    };
  });
}
