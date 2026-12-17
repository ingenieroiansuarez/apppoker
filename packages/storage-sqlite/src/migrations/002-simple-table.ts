import { isInt, isIntOrNull, isMethod, isSha256OrNull } from './001-initial';

const abort = (message: string) => `SELECT RAISE(ABORT, '${message}');`;
const closed = (sessionIdExpr: string) =>
  `(SELECT status FROM sessions WHERE id = ${sessionIdExpr}) = 'closed'`;

/**
 * "Sin foto y sin confirmación no se autoriza", salvo en la mesa sencilla. Un `CHECK` no puede mirar
 * otra tabla, así que la regla pasa a un trigger que consulta `sessions.simple`.
 */
const withoutProof = (row: 'NEW') => `
WHEN ${row}.authorized_at IS NOT NULL
  AND (${row}.photo_sha256 IS NULL OR ${row}.confirmed_at IS NULL)
  AND COALESCE((SELECT simple FROM sessions WHERE id = ${row}.session_id), 0) = 0
BEGIN ${abort('No se autoriza sin foto ni confirmación')} END;`;

/**
 * Mesa sencilla (docs/03, "Mesa sencilla"): la partida se marca como sencilla y sus jugadores son
 * números que existen solo esa noche (`players.session_id` apunta a la partida).
 *
 * `transactions` se reconstruye (SQLite no deja quitar un `CHECK`) con las mismas columnas y las
 * mismas reglas; solo la de "autorizar con prueba" pasa del `CHECK` a un trigger. Al borrar la tabla
 * vieja sus triggers se van primero, así que `DROP TABLE` no dispara "Nada se borra"; los triggers
 * se vuelven a crear abajo. Ninguna tabla apunta a `transactions`.
 */
export const simpleTable = `
ALTER TABLE sessions ADD COLUMN simple INTEGER NOT NULL DEFAULT 0 CHECK (simple IN (0, 1));
ALTER TABLE players ADD COLUMN session_id TEXT REFERENCES sessions (id);
CREATE INDEX players_session_id ON players (session_id);

CREATE TABLE transactions_v2 (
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
  CHECK ((rejected_at IS NULL AND voided_at IS NULL) OR COALESCE(length(trim(reason)), 0) > 0),
  CHECK (voided_at IS NULL OR authorized_at IS NOT NULL),
  CHECK (rejected_at IS NULL OR authorized_at IS NULL)
);
INSERT INTO transactions_v2 (id, session_id, player_id, kind, amount, chips, method, photo_sha256,
  created_at, confirmed_at, authorized_at, rejected_at, voided_at, reason)
SELECT id, session_id, player_id, kind, amount, chips, method, photo_sha256,
  created_at, confirmed_at, authorized_at, rejected_at, voided_at, reason
FROM transactions;
DROP TABLE transactions;
ALTER TABLE transactions_v2 RENAME TO transactions;
CREATE INDEX transactions_by_session ON transactions (session_id);

CREATE TRIGGER transactions_no_delete BEFORE DELETE ON transactions BEGIN ${abort('Nada se borra')} END;
CREATE TRIGGER transactions_closed_insert BEFORE INSERT ON transactions
WHEN ${closed('NEW.session_id')}
BEGIN ${abort('La partida está cerrada')} END;
CREATE TRIGGER transactions_closed_update BEFORE UPDATE ON transactions
WHEN ${closed('OLD.session_id')} OR ${closed('NEW.session_id')}
BEGIN ${abort('La partida está cerrada')} END;
CREATE TRIGGER transactions_proof_insert BEFORE INSERT ON transactions ${withoutProof('NEW')}
CREATE TRIGGER transactions_proof_update BEFORE UPDATE ON transactions ${withoutProof('NEW')}
`;
