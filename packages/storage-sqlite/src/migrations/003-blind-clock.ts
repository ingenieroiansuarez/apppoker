import { isInt, isIntOrNull } from './001-initial';

const abort = (message: string) => `SELECT RAISE(ABORT, '${message}');`;
const closed = (sessionIdExpr: string) =>
  `(SELECT status FROM sessions WHERE id = ${sessionIdExpr}) = 'closed'`;

/**
 * Reloj de ciegas (docs/03, "Reglas formales del reloj"; DT-018): uno por partida. Se guarda el
 * ancla (nivel y hora de inicio) y no el nivel actual, que se deriva. Los niveles van como JSON: son
 * una copia de la estructura escogida y solo cambian al configurar de nuevo.
 */
export const blindClock = `
CREATE TABLE session_clocks (
  session_id        TEXT    PRIMARY KEY REFERENCES sessions (id),
  levels_json       TEXT    NOT NULL CHECK (length(levels_json) > 2),
  status            TEXT    NOT NULL CHECK (status IN ('idle', 'running', 'paused')),
  anchor_level      INTEGER NOT NULL CHECK (${isInt('anchor_level')} AND anchor_level >= 0),
  anchor_started_at INTEGER NOT NULL CHECK (${isInt('anchor_started_at')}),
  paused_at         INTEGER CHECK (${isIntOrNull('paused_at')}),
  warning_seconds   INTEGER NOT NULL CHECK (${isInt('warning_seconds')} AND warning_seconds >= 0),
  updated_at        INTEGER NOT NULL CHECK (${isInt('updated_at')}),
  CHECK ((status = 'paused') = (paused_at IS NOT NULL))
);
CREATE TRIGGER session_clocks_no_delete BEFORE DELETE ON session_clocks BEGIN ${abort('Nada se borra')} END;
CREATE TRIGGER session_clocks_closed_insert BEFORE INSERT ON session_clocks
WHEN ${closed('NEW.session_id')}
BEGIN ${abort('La partida está cerrada')} END;
CREATE TRIGGER session_clocks_closed_update BEFORE UPDATE ON session_clocks
WHEN ${closed('OLD.session_id')}
BEGIN ${abort('La partida está cerrada')} END;
`;
