/**
 * Mesa sencilla (docs/03, "Mesa sencilla"): la partida se marca como sencilla y sus jugadores son
 * números que existen solo esa noche (`players.session_id` apunta a la partida).
 */
export const simpleTable = `
ALTER TABLE sessions ADD COLUMN simple INTEGER NOT NULL DEFAULT 0 CHECK (simple IN (0, 1));
ALTER TABLE players ADD COLUMN session_id TEXT REFERENCES sessions (id);
CREATE INDEX players_session_id ON players (session_id);
`;
