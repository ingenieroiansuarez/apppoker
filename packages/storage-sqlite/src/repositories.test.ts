import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type AuditEntry,
  type Debt,
  type DebtPayment,
  type Expense,
  type Payout,
  type Player,
  type Repositories,
  type Session,
  type SessionPlayer,
  type SessionTransaction,
  type Settings,
} from '@poker/application';
import { migrate } from './migrate';
import { sqliteRepositories } from './repositories';
import { SqlJsDriver } from './sql-js-driver';

const NOW = 1_765_000_000_000;
const SHA = 'b'.repeat(64);
const PIN = {
  algorithm: 'pbkdf2-sha256',
  iterations: 100_000,
  saltHex: '00ff',
  hashHex: 'ab',
} as const;

let driver: SqlJsDriver;
let repos: Repositories;

const player = (id: string, overrides: Partial<Player> = {}): Player => ({
  id,
  name: `Jugador ${id}`,
  phone: null,
  active: true,
  createdAt: NOW,
  pin: PIN,
  failedAttempts: 0,
  lockedUntil: null,
  sessionId: null,
  ...overrides,
});

const session = (id: string, overrides: Partial<Session> = {}): Session => ({
  id,
  type: 'cash_game',
  status: 'open',
  houseFee: 100_000,
  buyIn: { amount: 100_000, chips: 10_000 },
  rebuy: null,
  addOn: null,
  payoutBps: [],
  createdAt: NOW,
  settlingAt: null,
  closedAt: null,
  ledgerHash: null,
  simple: false,
  ...overrides,
});

beforeEach(async () => {
  driver = await SqlJsDriver.open();
  await driver.execute('PRAGMA foreign_keys = ON');
  await migrate(driver, NOW);
  repos = sqliteRepositories(driver);
  await repos.players.insert(player('p1'));
  await repos.players.insert(
    player('p2', { pin: null, phone: '300', active: false, lockedUntil: NOW }),
  );
  await repos.sessions.insert(session('s1'));
});

describe('ida y vuelta: lo que se guarda es lo que se lee', () => {
  it('ajustes: de fábrica si no hay fila, y luego insertar o actualizar la única fila', async () => {
    expect(await repos.settings.get()).toEqual(DEFAULT_SETTINGS);
    const settings: Settings = {
      houseName: 'Donde Pacho',
      defaultHouseFee: 0,
      defaultChipValue: 20,
      accounts: { nequi: '300', daviplata: null, bank: 'Ahorros 123' },
      banker: { pin: PIN, failedAttempts: 2, lockedUntil: NOW },
    };
    await repos.settings.save(settings);
    expect(await repos.settings.get()).toEqual(settings);
    await repos.settings.save(DEFAULT_SETTINGS);
    expect(await repos.settings.get()).toEqual(DEFAULT_SETTINGS);
    expect(await driver.query('SELECT count(*) AS n FROM settings')).toEqual([{ n: 1 }]);
  });

  it('jugadores, en orden de creación', async () => {
    expect(await repos.players.get('p2')).toEqual(
      player('p2', { pin: null, phone: '300', active: false, lockedUntil: NOW }),
    );
    expect((await repos.players.list()).map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(await repos.players.get('nadie')).toBeNull();
    const updated = player('p1', { name: 'Ana', failedAttempts: 3 });
    await repos.players.update(updated);
    expect(await repos.players.get('p1')).toEqual(updated);
  });

  it('mesa sencilla y sus jugadores por número (solo esa noche)', async () => {
    await repos.sessions.insert(session('s2', { simple: true }));
    await repos.players.insert(player('n1', { pin: null, sessionId: 's2' }));
    expect(await repos.sessions.get('s2')).toEqual(session('s2', { simple: true }));
    expect(await repos.players.get('n1')).toEqual(player('n1', { pin: null, sessionId: 's2' }));
    expect((await repos.sessions.get('s1'))?.simple).toBe(false);
    expect((await repos.players.get('p1'))?.sessionId).toBeNull();
    await expect(repos.players.insert(player('n2', { sessionId: 'no-existe' }))).rejects.toThrow(
      'FOREIGN KEY',
    );
  });

  it('partidas con y sin recarga, add-on y % de premios', async () => {
    const full = session('s2', {
      type: 'tournament_rebuy_addon',
      rebuy: { amount: 50_000, chips: 5_000 },
      addOn: { amount: 30_000, chips: 3_000 },
      payoutBps: [5_000, 3_000, 2_000],
    });
    await repos.sessions.insert(full);
    expect(await repos.sessions.get('s2')).toEqual(full);
    expect((await repos.sessions.list()).map((s) => s.id)).toEqual(['s1', 's2']);
    const closed = {
      ...full,
      status: 'closed',
      settlingAt: NOW,
      closedAt: NOW,
      ledgerHash: SHA,
    } as const;
    await repos.sessions.update(closed);
    expect(await repos.sessions.get('s2')).toEqual(closed);
    expect(await repos.sessions.get('nadie')).toBeNull();
  });

  it('jugadores de la partida, en orden de asiento', async () => {
    const second: SessionPlayer = {
      sessionId: 's1',
      playerId: 'p1',
      seat: 2,
      joinedAt: NOW,
      leftAt: null,
      finalChips: null,
      place: null,
    };
    const first: SessionPlayer = {
      ...second,
      playerId: 'p2',
      seat: 1,
      leftAt: NOW,
      finalChips: 0,
      place: 3,
    };
    await repos.sessionPlayers.insert(second);
    await repos.sessionPlayers.insert(first);
    expect(await repos.sessionPlayers.listBySession('s1')).toEqual([first, second]);
    await repos.sessionPlayers.update({ ...second, finalChips: 12_000 });
    expect((await repos.sessionPlayers.listBySession('s1'))[1]?.finalChips).toBe(12_000);
  });

  it('movimientos en todos sus estados', async () => {
    const pendingOne: SessionTransaction = {
      id: 't1',
      sessionId: 's1',
      playerId: 'p1',
      kind: 'buy_in',
      amount: 100_000,
      chips: 10_000,
      method: 'nequi',
      photoSha256: null,
      createdAt: NOW,
      confirmedAt: null,
      authorizedAt: null,
      rejectedAt: null,
      voidedAt: null,
      reason: null,
    };
    const voided: SessionTransaction = {
      ...pendingOne,
      id: 't2',
      kind: 'rebuy',
      method: 'daviplata',
      photoSha256: SHA,
      confirmedAt: NOW + 1,
      authorizedAt: NOW + 2,
      voidedAt: NOW + 3,
      reason: 'Era de otro',
    };
    await repos.transactions.insert(pendingOne);
    await repos.transactions.insert(voided);
    expect(await repos.transactions.listBySession('s1')).toEqual([pendingOne, voided]);
    const rejected = { ...pendingOne, rejectedAt: NOW, reason: 'Foto borrosa' };
    await repos.transactions.update(rejected);
    expect(await repos.transactions.get('t1')).toEqual(rejected);
    expect(await repos.transactions.get('nadie')).toBeNull();
    expect(await repos.transactions.listBySession('s9')).toEqual([]);
  });

  it('gastos con quiénes lo comparten, en el orden dado', async () => {
    const byBank: Expense = {
      id: 'e1',
      sessionId: 's1',
      description: 'Pizza',
      amount: 90_000,
      paidBy: { kind: 'bank' },
      method: 'cash',
      photoSha256: SHA,
      createdAt: NOW,
      sharedBy: ['p2', 'p1'],
    };
    const byPlayer: Expense = {
      ...byBank,
      id: 'e2',
      paidBy: { kind: 'player', playerId: 'p1' },
      photoSha256: null,
      sharedBy: ['p1'],
    };
    await repos.expenses.insert(byBank);
    await repos.expenses.insert(byPlayer);
    expect(await repos.expenses.listBySession('s1')).toEqual([byBank, byPlayer]);
  });

  it('pagos a la casa y a jugadores, pendientes y hechos', async () => {
    const house: Payout = {
      id: 'o1',
      sessionId: 's1',
      to: { kind: 'house' },
      amount: 100_000,
      method: null,
      photoSha256: null,
      paidAt: null,
    };
    const toPlayer: Payout = {
      ...house,
      id: 'o2',
      to: { kind: 'player', playerId: 'p1' },
      amount: -20_000,
    };
    await repos.payouts.insert(house);
    await repos.payouts.insert(toPlayer);
    expect(await repos.payouts.listBySession('s1')).toEqual([house, toPlayer]);
    const paid = { ...toPlayer, method: 'bank', photoSha256: SHA, paidAt: NOW } as const;
    await repos.payouts.update(paid);
    expect(await repos.payouts.get('o2')).toEqual(paid);
    expect(await repos.payouts.get('nadie')).toBeNull();
  });

  it('deudas y sus pagos', async () => {
    const debt: Debt = {
      id: 'd1',
      playerId: 'p1',
      amount: -20_000,
      originSessionId: 's1',
      createdAt: NOW,
    };
    await repos.debts.insert(debt);
    expect(await repos.debts.get('d1')).toEqual(debt);
    expect(await repos.debts.list()).toEqual([debt]);
    expect(await repos.debts.get('nadie')).toBeNull();
    const outside: DebtPayment = {
      id: 'dp1',
      debtId: 'd1',
      sessionId: null,
      amount: -5_000,
      method: 'cash',
      paidAt: NOW,
    };
    const inSession: DebtPayment = { ...outside, id: 'dp2', sessionId: 's1' };
    await repos.debtPayments.insert(outside);
    await repos.debtPayments.insert(inSession);
    expect(await repos.debtPayments.listByDebt('d1')).toEqual([outside, inSession]);
    expect(await repos.debtPayments.listBySession('s1')).toEqual([inSession]);
  });

  it('auditoría con actor banquero o jugador, y antes/después como JSON', async () => {
    const byBanker: AuditEntry = {
      id: 'a1',
      at: NOW,
      actor: { kind: 'banker' },
      action: 'session.create',
      entityType: 'session',
      entityId: 's1',
      before: null,
      after: { nested: { list: [1, 'dos', null] } },
    };
    const byPlayer: AuditEntry = {
      ...byBanker,
      id: 'a2',
      actor: { kind: 'player', playerId: 'p1' },
      before: undefined,
    };
    await repos.audit.append(byBanker);
    await repos.audit.append(byPlayer);
    expect(await repos.audit.list()).toEqual([byBanker, { ...byPlayer, before: null }]);
  });
});

describe('errores de programación', () => {
  it('actualizar algo que no existe lanza', async () => {
    await expect(repos.players.update(player('nadie'))).rejects.toThrow('No existe: player nadie');
    await expect(repos.sessions.update(session('nadie'))).rejects.toThrow(
      'No existe: session nadie',
    );
  });

  it('un PIN guardado dañado lanza al leer', async () => {
    await driver.run('UPDATE players SET pin = \'{"algorithm":"md5"}\' WHERE id = \'p1\'');
    await expect(repos.players.get('p1')).rejects.toThrow('pin no es un PIN guardado válido');
    await driver.run("UPDATE players SET pin = 'null' WHERE id = 'p1'");
    await expect(repos.players.get('p1')).rejects.toThrow('pin no es un PIN guardado válido');
  });

  it('un % de premios dañado lanza al leer', async () => {
    await driver.run("UPDATE sessions SET payout_bps = '[1.5]' WHERE id = 's1'");
    await expect(repos.sessions.get('s1')).rejects.toThrow(
      'payout_bps debía ser una lista de enteros',
    );
    await driver.run("UPDATE sessions SET payout_bps = '{}' WHERE id = 's1'");
    await expect(repos.sessions.list()).rejects.toThrow(
      'payout_bps debía ser una lista de enteros',
    );
  });
});
