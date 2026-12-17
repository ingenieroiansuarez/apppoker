import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrate';
import { SqlJsDriver } from './sql-js-driver';

const NOW = 1_765_000_000_000;
const PHOTO = 'a'.repeat(64);
let db: SqlJsDriver;

async function seed(status: 'open' | 'settling' | 'closed' = 'open') {
  await db.execute(`
    INSERT INTO players (id, name, active, created_at, failed_attempts) VALUES ('p1', 'Ana', 1, ${NOW}, 0);
    INSERT INTO sessions (id, type, status, house_fee, buy_in_amount, buy_in_chips, payout_bps, created_at)
      VALUES ('s1', 'cash_game', 'open', 100000, 100000, 10000, '[]', ${NOW});
    INSERT INTO session_players (session_id, player_id, seat, joined_at) VALUES ('s1', 'p1', 1, ${NOW});
    INSERT INTO transactions (id, session_id, player_id, kind, amount, chips, method, created_at)
      VALUES ('t1', 's1', 'p1', 'buy_in', 100000, 10000, 'cash', ${NOW});
    INSERT INTO expenses (id, session_id, description, amount, paid_by, method, created_at)
      VALUES ('e1', 's1', 'Hielo', 5000, 'bank', 'cash', ${NOW});
    INSERT INTO expense_shares (expense_id, player_id, position) VALUES ('e1', 'p1', 0);
    INSERT INTO payouts (id, session_id, to_kind, amount) VALUES ('o1', 's1', 'house', 100000);
    INSERT INTO debts (id, player_id, amount, origin_session_id, created_at) VALUES ('d1', 'p1', 5000, 's1', ${NOW});
    INSERT INTO debt_payments (id, debt_id, amount, method, paid_at) VALUES ('dp1', 'd1', 5000, 'cash', ${NOW});
    INSERT INTO session_clocks (session_id, levels_json, status, anchor_level, anchor_started_at, warning_seconds, updated_at)
      VALUES ('s1', '[{"smallBlind":100,"bigBlind":200,"ante":0,"minutes":15,"isBreak":false}]', 'idle', 0, 0, 60, ${NOW});
    INSERT INTO audit_log (id, at, actor_kind, action, entity_type, entity_id, before_json, after_json)
      VALUES ('a1', ${NOW}, 'banker', 'x', 'y', 'z', 'null', 'null');
  `);
  if (status !== 'open') await db.run("UPDATE sessions SET status = 'settling' WHERE id = 's1'");
  if (status === 'closed') {
    await db.run(
      "UPDATE sessions SET status = 'closed', closed_at = ?, ledger_hash = ? WHERE id = 's1'",
      [NOW, PHOTO],
    );
  }
}

beforeEach(async () => {
  db = await SqlJsDriver.open();
  await db.execute('PRAGMA foreign_keys = ON');
  await migrate(db, NOW);
});

describe('nada se borra', () => {
  it.each([
    'settings',
    'players',
    'sessions',
    'session_players',
    'session_clocks',
    'transactions',
    'expenses',
    'expense_shares',
    'payouts',
    'debts',
    'debt_payments',
    'audit_log',
    'schema_migrations',
  ])('DELETE en %s se rechaza', async (table) => {
    await seed();
    await db.execute(
      `INSERT INTO settings (id, house_name, default_house_fee, default_chip_value, banker_failed_attempts)
       VALUES (1, 'Casa', 0, 10, 0)`,
    );
    await expect(db.run(`DELETE FROM ${table}`)).rejects.toThrow('Nada se borra');
  });
});

describe('solo inserción', () => {
  it.each([
    ["UPDATE audit_log SET action = 'otra'"],
    ['UPDATE debts SET amount = 1'],
    ['UPDATE debt_payments SET amount = 1'],
    ['UPDATE expense_shares SET position = 5'],
  ])('%s se rechaza', async (sql) => {
    await seed();
    await expect(db.run(sql)).rejects.toThrow('Solo inserción');
  });
});

describe('una partida cerrada no cambia', () => {
  it('con la partida abierta o en cierre, sí se puede escribir', async () => {
    await seed('settling');
    await db.run("UPDATE payouts SET paid_at = ?, method = 'cash' WHERE id = 'o1'", [NOW]);
  });

  it.each([
    ["UPDATE sessions SET house_fee = 0 WHERE id = 's1'"],
    ["UPDATE session_players SET final_chips = 1 WHERE session_id = 's1'"],
    ["UPDATE transactions SET method = 'nequi' WHERE id = 't1'"],
    ["UPDATE expenses SET description = 'Otro' WHERE id = 'e1'"],
    ["UPDATE payouts SET paid_at = 1, method = 'cash' WHERE id = 'o1'"],
    [
      `INSERT INTO transactions (id, session_id, player_id, kind, amount, chips, method, created_at)
       VALUES ('t2', 's1', 'p1', 'rebuy', 1, 1, 'cash', 1)`,
    ],
    [
      `INSERT INTO expenses (id, session_id, description, amount, paid_by, method, created_at)
       VALUES ('e2', 's1', 'Pizza', 1, 'bank', 'cash', 1)`,
    ],
    ["INSERT INTO payouts (id, session_id, to_kind, amount) VALUES ('o2', 's1', 'house', 1)"],
  ])('%s se rechaza', async (sql) => {
    await seed('closed');
    await expect(db.run(sql)).rejects.toThrow('La partida está cerrada');
  });

  it('no se puede sentar a nadie ni agregar quién comparte un gasto', async () => {
    await seed('settling');
    await db.execute(`
      INSERT INTO players (id, name, active, created_at, failed_attempts) VALUES ('p2', 'Beto', 1, ${NOW}, 0);`);
    await db.run(
      "UPDATE sessions SET status = 'closed', closed_at = ?, ledger_hash = ? WHERE id = 's1'",
      [NOW, PHOTO],
    );
    await expect(
      db.run(
        "INSERT INTO session_players (session_id, player_id, seat, joined_at) VALUES ('s1', 'p2', 2, 1)",
      ),
    ).rejects.toThrow('La partida está cerrada');
    await expect(
      db.run("INSERT INTO expense_shares (expense_id, player_id, position) VALUES ('e1', 'p2', 1)"),
    ).rejects.toThrow('La partida está cerrada');
  });

  it('las deudas y sus pagos sí se agregan después del cierre', async () => {
    await seed('closed');
    await db.run(
      "INSERT INTO debt_payments (id, debt_id, amount, method, paid_at) VALUES ('dp2', 'd1', 1, 'cash', 1)",
    );
  });
});

describe('restricciones de los datos', () => {
  it.each([
    ['monto decimal', "UPDATE transactions SET amount = 1.5 WHERE id = 't1'"],
    ['monto en cero', "UPDATE transactions SET amount = 0 WHERE id = 't1'"],
    ['medio de pago desconocido', "UPDATE transactions SET method = 'bitcoin' WHERE id = 't1'"],
    [
      'autorizar sin foto ni confirmación',
      "UPDATE transactions SET authorized_at = 1 WHERE id = 't1'",
    ],
    ['rechazar sin motivo', "UPDATE transactions SET rejected_at = 1 WHERE id = 't1'"],
    ['foto que no es SHA-256', "UPDATE transactions SET photo_sha256 = 'abc' WHERE id = 't1'"],
    ['estado desconocido', "UPDATE sessions SET status = 'borrada' WHERE id = 's1'"],
    ['cerrar sin huella', "UPDATE sessions SET status = 'closed', closed_at = 1 WHERE id = 's1'"],
    ['recarga con monto y sin fichas', "UPDATE sessions SET rebuy_amount = 1 WHERE id = 's1'"],
    ['pago de cero', "UPDATE payouts SET amount = 0 WHERE id = 'o1'"],
    ['pago marcado sin medio', "UPDATE payouts SET paid_at = 1 WHERE id = 'o1'"],
    ['pago a jugador sin jugador', "UPDATE payouts SET to_kind = 'player' WHERE id = 'o1'"],
    ['jugador que no existe', "UPDATE transactions SET player_id = 'nadie' WHERE id = 't1'"],
    [
      'asiento repetido',
      "INSERT INTO players (id, name, active, created_at, failed_attempts) VALUES ('p2','B',1,1,0); INSERT INTO session_players (session_id, player_id, seat, joined_at) VALUES ('s1','p2',1,1)",
    ],
  ])('%s se rechaza', async (_what, sql) => {
    await seed();
    await expect(db.execute(sql)).rejects.toThrow();
  });

  it('autorizar sin prueba también se rechaza al insertar', async () => {
    await seed();
    await expect(
      db.run(
        `INSERT INTO transactions (id, session_id, player_id, kind, amount, chips, method, created_at, authorized_at)
         VALUES ('t2', 's1', 'p1', 'rebuy', 100000, 10000, 'cash', ?, ?)`,
        [NOW, NOW],
      ),
    ).rejects.toThrow('No se autoriza sin foto ni confirmación');
  });

  it('en la mesa sencilla el banquero autoriza sin foto ni confirmación (docs/03)', async () => {
    await seed();
    await db.run("UPDATE sessions SET simple = 1 WHERE id = 's1'");
    await db.run("UPDATE transactions SET authorized_at = 1 WHERE id = 't1'");
    await db.run(
      `INSERT INTO transactions (id, session_id, player_id, kind, amount, chips, method, created_at, authorized_at)
       VALUES ('t2', 's1', 'p1', 'rebuy', 100000, 10000, 'cash', ?, ?)`,
      [NOW, NOW],
    );
  });

  it('las reglas de transactions siguen después de reconstruir la tabla', async () => {
    await seed('closed');
    await expect(
      db.run("UPDATE transactions SET method = 'nequi' WHERE id = 't1'"),
    ).rejects.toThrow('La partida está cerrada');
    await expect(db.run("DELETE FROM transactions WHERE id = 't1'")).rejects.toThrow(
      'Nada se borra',
    );
  });

  it('anular exige que estuviera autorizado', async () => {
    await seed();
    await expect(
      db.run("UPDATE transactions SET voided_at = 1, reason = 'x' WHERE id = 't1'"),
    ).rejects.toThrow();
    await db.run(
      "UPDATE transactions SET photo_sha256 = ?, confirmed_at = 1, authorized_at = 2 WHERE id = 't1'",
      [PHOTO],
    );
    await db.run("UPDATE transactions SET voided_at = 3, reason = 'Era de otro' WHERE id = 't1'");
  });
});

describe('reloj de ciegas', () => {
  it('con la partida cerrada no cambia', async () => {
    await seed('closed');
    await expect(db.run("UPDATE session_clocks SET status = 'running'")).rejects.toThrow(
      'La partida está cerrada',
    );
  });

  it('pausado si y solo si tiene la hora de la pausa', async () => {
    await seed();
    await expect(db.run("UPDATE session_clocks SET status = 'paused'")).rejects.toThrow();
    await db.run("UPDATE session_clocks SET status = 'paused', paused_at = ?", [NOW]);
  });

  it('el aviso previo y el nivel son enteros no negativos', async () => {
    await seed();
    await expect(db.run('UPDATE session_clocks SET warning_seconds = -1')).rejects.toThrow();
    await expect(db.run('UPDATE session_clocks SET anchor_level = 1.5')).rejects.toThrow();
  });
});
