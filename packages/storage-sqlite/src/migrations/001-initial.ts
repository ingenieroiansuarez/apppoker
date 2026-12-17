/**
 * Esquema inicial (docs/02, "Modelo de datos"), para la mesa libre de H2.
 * `blind_structures` y `session_clock` llegan con su propia migración en H3/H4.
 *
 * Reglas:
 * - Montos y fechas son `INTEGER` (pesos enteros y milisegundos UTC). Los `CHECK` de `typeof` impiden
 *   que entre un decimal o un texto, porque SQLite no lo impide solo.
 * - Nada se borra: un trigger por tabla impide `DELETE`.
 * - Una partida `closed` no cambia, ni ninguna fila que dependa de ella.
 * - `audit_log`, `debts` y `debt_payments` son de solo inserción.
 * - Solo se usa SQL que existe desde hace años en SQLite (nada de `STRICT` ni de funciones JSON): el
 *   celular puede traer una versión vieja (docs/02, "Riesgos").
 */

export const isInt = (column: string): string => `typeof(${column}) = 'integer'`;
export const isIntOrNull = (column: string): string =>
  `(${column} IS NULL OR typeof(${column}) = 'integer')`;
export const isMethod = (column: string): string =>
  `${column} IN ('cash', 'nequi', 'daviplata', 'bank')`;
export const isSha256OrNull = (column: string): string =>
  `(${column} IS NULL OR (length(${column}) = 64 AND ${column} NOT GLOB '*[^0-9a-f]*'))`;

const TABLES = `
CREATE TABLE settings (
  id                     INTEGER PRIMARY KEY CHECK (id = 1),
  house_name             TEXT    NOT NULL CHECK (length(trim(house_name)) > 0),
  default_house_fee      INTEGER NOT NULL CHECK (${isInt('default_house_fee')} AND default_house_fee >= 0),
  default_chip_value     INTEGER NOT NULL CHECK (${isInt('default_chip_value')} AND default_chip_value > 0),
  nequi_account          TEXT,
  daviplata_account      TEXT,
  bank_account           TEXT,
  banker_pin             TEXT,
  banker_failed_attempts INTEGER NOT NULL CHECK (${isInt('banker_failed_attempts')} AND banker_failed_attempts >= 0),
  banker_locked_until    INTEGER CHECK (${isIntOrNull('banker_locked_until')})
);

CREATE TABLE players (
  id              TEXT    PRIMARY KEY,
  name            TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  phone           TEXT,
  active          INTEGER NOT NULL CHECK (active IN (0, 1)),
  created_at      INTEGER NOT NULL CHECK (${isInt('created_at')}),
  pin             TEXT,
  failed_attempts INTEGER NOT NULL CHECK (${isInt('failed_attempts')} AND failed_attempts >= 0),
  locked_until    INTEGER CHECK (${isIntOrNull('locked_until')})
);

CREATE TABLE sessions (
  id             TEXT    PRIMARY KEY,
  type           TEXT    NOT NULL CHECK (type IN ('cash_game', 'tournament_freezeout', 'tournament_rebuy', 'tournament_rebuy_addon')),
  status         TEXT    NOT NULL CHECK (status IN ('open', 'settling', 'closed')),
  house_fee      INTEGER NOT NULL CHECK (${isInt('house_fee')} AND house_fee >= 0),
  buy_in_amount  INTEGER NOT NULL CHECK (${isInt('buy_in_amount')} AND buy_in_amount > 0),
  buy_in_chips   INTEGER NOT NULL CHECK (${isInt('buy_in_chips')} AND buy_in_chips > 0),
  rebuy_amount   INTEGER CHECK (${isIntOrNull('rebuy_amount')} AND (rebuy_amount IS NULL OR rebuy_amount > 0)),
  rebuy_chips    INTEGER CHECK (${isIntOrNull('rebuy_chips')} AND (rebuy_chips IS NULL OR rebuy_chips > 0)),
  add_on_amount  INTEGER CHECK (${isIntOrNull('add_on_amount')} AND (add_on_amount IS NULL OR add_on_amount > 0)),
  add_on_chips   INTEGER CHECK (${isIntOrNull('add_on_chips')} AND (add_on_chips IS NULL OR add_on_chips > 0)),
  payout_bps     TEXT    NOT NULL,
  created_at     INTEGER NOT NULL CHECK (${isInt('created_at')}),
  settling_at    INTEGER CHECK (${isIntOrNull('settling_at')}),
  closed_at      INTEGER CHECK (${isIntOrNull('closed_at')}),
  ledger_hash    TEXT    CHECK (${isSha256OrNull('ledger_hash')}),
  CHECK ((rebuy_amount IS NULL) = (rebuy_chips IS NULL)),
  CHECK ((add_on_amount IS NULL) = (add_on_chips IS NULL)),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL AND ledger_hash IS NOT NULL))
);

CREATE TABLE session_players (
  session_id  TEXT    NOT NULL REFERENCES sessions (id),
  player_id   TEXT    NOT NULL REFERENCES players (id),
  seat        INTEGER NOT NULL CHECK (${isInt('seat')} AND seat > 0),
  joined_at   INTEGER NOT NULL CHECK (${isInt('joined_at')}),
  left_at     INTEGER CHECK (${isIntOrNull('left_at')}),
  final_chips INTEGER CHECK (${isIntOrNull('final_chips')} AND (final_chips IS NULL OR final_chips >= 0)),
  place       INTEGER CHECK (${isIntOrNull('place')} AND (place IS NULL OR place > 0)),
  PRIMARY KEY (session_id, player_id),
  UNIQUE (session_id, seat)
);

CREATE TABLE transactions (
  id            TEXT    PRIMARY KEY,
  session_id    TEXT    NOT NULL REFERENCES sessions (id),
  player_id     TEXT    NOT NULL REFERENCES players (id),
  kind          TEXT    NOT NULL CHECK (kind IN ('buy_in', 'rebuy', 'add_on')),
  amount        INTEGER NOT NULL CHECK (${isInt('amount')} AND amount > 0),
  chips         INTEGER NOT NULL CHECK (${isInt('chips')} AND chips > 0),
  method        TEXT    NOT NULL CHECK (${isMethod('method')}),
  photo_sha256  TEXT    CHECK (${isSha256OrNull('photo_sha256')}),
  created_at    INTEGER NOT NULL CHECK (${isInt('created_at')}),
  confirmed_at  INTEGER CHECK (${isIntOrNull('confirmed_at')}),
  authorized_at INTEGER CHECK (${isIntOrNull('authorized_at')}),
  rejected_at   INTEGER CHECK (${isIntOrNull('rejected_at')}),
  voided_at     INTEGER CHECK (${isIntOrNull('voided_at')}),
  reason        TEXT,
  -- No se autoriza sin foto ni sin la confirmación del jugador.
  CHECK (authorized_at IS NULL OR (photo_sha256 IS NOT NULL AND confirmed_at IS NOT NULL)),
  -- Rechazar o anular exige motivo; anular exige que estuviera autorizado.
  -- Ojo: un CHECK que da NULL pasa; por eso el COALESCE (un motivo NULL no es un motivo).
  CHECK ((rejected_at IS NULL AND voided_at IS NULL) OR COALESCE(length(trim(reason)), 0) > 0),
  CHECK (voided_at IS NULL OR authorized_at IS NOT NULL),
  CHECK (rejected_at IS NULL OR authorized_at IS NULL)
);
CREATE INDEX transactions_by_session ON transactions (session_id);

CREATE TABLE expenses (
  id            TEXT    PRIMARY KEY,
  session_id    TEXT    NOT NULL REFERENCES sessions (id),
  description   TEXT    NOT NULL CHECK (length(trim(description)) > 0),
  amount        INTEGER NOT NULL CHECK (${isInt('amount')} AND amount > 0),
  paid_by       TEXT    NOT NULL CHECK (paid_by IN ('bank', 'player')),
  paid_by_player_id TEXT REFERENCES players (id),
  method        TEXT    NOT NULL CHECK (${isMethod('method')}),
  photo_sha256  TEXT    CHECK (${isSha256OrNull('photo_sha256')}),
  created_at    INTEGER NOT NULL CHECK (${isInt('created_at')}),
  CHECK ((paid_by = 'player') = (paid_by_player_id IS NOT NULL))
);
CREATE INDEX expenses_by_session ON expenses (session_id);

CREATE TABLE expense_shares (
  expense_id TEXT    NOT NULL REFERENCES expenses (id),
  player_id  TEXT    NOT NULL REFERENCES players (id),
  position   INTEGER NOT NULL CHECK (${isInt('position')} AND position >= 0),
  PRIMARY KEY (expense_id, player_id),
  UNIQUE (expense_id, position)
);

CREATE TABLE payouts (
  id           TEXT    PRIMARY KEY,
  session_id   TEXT    NOT NULL REFERENCES sessions (id),
  to_kind      TEXT    NOT NULL CHECK (to_kind IN ('house', 'player')),
  to_player_id TEXT    REFERENCES players (id),
  amount       INTEGER NOT NULL CHECK (${isInt('amount')} AND amount <> 0),
  method       TEXT    CHECK (method IS NULL OR ${isMethod('method')}),
  photo_sha256 TEXT    CHECK (${isSha256OrNull('photo_sha256')}),
  paid_at      INTEGER CHECK (${isIntOrNull('paid_at')}),
  CHECK ((to_kind = 'player') = (to_player_id IS NOT NULL)),
  CHECK ((paid_at IS NULL) = (method IS NULL))
);
CREATE INDEX payouts_by_session ON payouts (session_id);

CREATE TABLE debts (
  id                TEXT    PRIMARY KEY,
  player_id         TEXT    NOT NULL REFERENCES players (id),
  amount            INTEGER NOT NULL CHECK (${isInt('amount')} AND amount <> 0),
  origin_session_id TEXT    NOT NULL REFERENCES sessions (id),
  created_at        INTEGER NOT NULL CHECK (${isInt('created_at')})
);

CREATE TABLE debt_payments (
  id         TEXT    PRIMARY KEY,
  debt_id    TEXT    NOT NULL REFERENCES debts (id),
  session_id TEXT    REFERENCES sessions (id),
  amount     INTEGER NOT NULL CHECK (${isInt('amount')} AND amount <> 0),
  method     TEXT    NOT NULL CHECK (${isMethod('method')}),
  paid_at    INTEGER NOT NULL CHECK (${isInt('paid_at')})
);
CREATE INDEX debt_payments_by_debt ON debt_payments (debt_id);
CREATE INDEX debt_payments_by_session ON debt_payments (session_id);

CREATE TABLE audit_log (
  id              TEXT    PRIMARY KEY,
  at              INTEGER NOT NULL CHECK (${isInt('at')}),
  actor_kind      TEXT    NOT NULL CHECK (actor_kind IN ('banker', 'player')),
  actor_player_id TEXT    REFERENCES players (id),
  action          TEXT    NOT NULL,
  entity_type     TEXT    NOT NULL,
  entity_id       TEXT    NOT NULL,
  before_json     TEXT    NOT NULL,
  after_json      TEXT    NOT NULL,
  CHECK ((actor_kind = 'player') = (actor_player_id IS NOT NULL))
);
`;

const ALL_TABLES = [
  'settings',
  'players',
  'sessions',
  'session_players',
  'transactions',
  'expenses',
  'expense_shares',
  'payouts',
  'debts',
  'debt_payments',
  'audit_log',
  'schema_migrations',
] as const;

const abort = (message: string) => `SELECT RAISE(ABORT, '${message}');`;

const noDelete = ALL_TABLES.map(
  (table) =>
    `CREATE TRIGGER ${table}_no_delete BEFORE DELETE ON ${table} BEGIN ${abort('Nada se borra')} END;`,
).join('\n');

const insertOnly = ['audit_log', 'debts', 'debt_payments']
  .map(
    (table) =>
      `CREATE TRIGGER ${table}_insert_only BEFORE UPDATE ON ${table} BEGIN ${abort('Solo inserción')} END;`,
  )
  .join('\n');

const closed = (sessionIdExpr: string) =>
  `(SELECT status FROM sessions WHERE id = ${sessionIdExpr}) = 'closed'`;

/** Tablas con `session_id`: no se insertan ni se cambian filas de una partida cerrada. */
const closedSessionGuards = ['session_players', 'transactions', 'expenses', 'payouts']
  .map(
    (table) => `
CREATE TRIGGER ${table}_closed_insert BEFORE INSERT ON ${table}
WHEN ${closed('NEW.session_id')}
BEGIN ${abort('La partida está cerrada')} END;
CREATE TRIGGER ${table}_closed_update BEFORE UPDATE ON ${table}
WHEN ${closed('OLD.session_id')} OR ${closed('NEW.session_id')}
BEGIN ${abort('La partida está cerrada')} END;`,
  )
  .join('\n');

const TRIGGERS = `
${noDelete}
${insertOnly}
${closedSessionGuards}
CREATE TRIGGER sessions_closed_update BEFORE UPDATE ON sessions
WHEN OLD.status = 'closed'
BEGIN ${abort('La partida está cerrada')} END;
CREATE TRIGGER expense_shares_closed_insert BEFORE INSERT ON expense_shares
WHEN ${closed('(SELECT session_id FROM expenses WHERE id = NEW.expense_id)')}
BEGIN ${abort('La partida está cerrada')} END;
CREATE TRIGGER expense_shares_no_update BEFORE UPDATE ON expense_shares
BEGIN ${abort('Solo inserción')} END;
`;

export const initialSchema = `${TABLES}\n${TRIGGERS}`;
