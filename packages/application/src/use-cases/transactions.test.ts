import { transactionStatus } from '@poker/core';
import { describe, expect, it } from 'vitest';
import {
  buyAuthorized,
  createTestDependencies,
  expectErr,
  openCashGame,
  PHOTO,
  pinFor,
  register,
  seedPlayers,
  unwrap,
} from '../testing';
import { confirmSettlement } from './closing';
import { recordPlayerLeft } from './sessions';
import {
  attachTransactionPhoto,
  authorizeTransaction,
  confirmTransactionWithPin,
  registerTransaction,
  rejectTransaction,
  voidTransaction,
} from './transactions';

async function table() {
  const deps = createTestDependencies();
  const [ana, beto] = await seedPlayers(deps, ['Ana', 'Beto']);
  const session = await openCashGame(deps, [ana!, beto!]);
  return { deps, ana: ana!, beto: beto!, session };
}

describe('registrar un movimiento', () => {
  it('toma monto y fichas de la partida y queda pendiente', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana, 'buy_in', null);
    expect(transaction).toMatchObject({
      sessionId: session.id,
      playerId: ana.id,
      kind: 'buy_in',
      amount: 100_000,
      chips: 10_000,
      method: 'nequi',
      photoSha256: null,
      createdAt: deps.clock.now(),
    });
    expect(transactionStatus(transaction)).toBe('pending');
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'transaction.create', entityId: transaction.id });
  });

  it('una sola entrada activa por jugador; recarga y add-on necesitan entrada', async () => {
    const { deps, ana, session } = await table();
    const rebuyFirst = await registerTransaction(deps, {
      sessionId: session.id,
      playerId: ana.id,
      kind: 'rebuy',
      method: 'cash',
      photoSha256: null,
    });
    expect(expectErr(rebuyFirst, 'PURCHASE_NOT_AVAILABLE').details).toEqual({
      kind: 'rebuy',
      reason: 'no_buy_in',
    });

    const buyIn = await register(deps, session, ana);
    const second = await registerTransaction(deps, {
      sessionId: session.id,
      playerId: ana.id,
      kind: 'buy_in',
      method: 'cash',
      photoSha256: null,
    });
    expect(expectErr(second, 'PURCHASE_NOT_AVAILABLE').details).toMatchObject({
      reason: 'already_bought_in',
    });
    expect((await register(deps, session, ana, 'rebuy')).amount).toBe(100_000);

    unwrap(await rejectTransaction(deps, { transactionId: buyIn.id, reason: 'No llegó' }));
    expect((await register(deps, session, ana, 'buy_in')).kind).toBe('buy_in');
  });

  it('sin recarga configurada o sin add-on (mesa libre), no se puede comprar', async () => {
    const deps = createTestDependencies();
    const [ana] = await seedPlayers(deps, ['Ana']);
    const session = await openCashGame(deps, [ana!], { rebuy: false });
    await register(deps, session, ana!);
    for (const kind of ['rebuy', 'add_on'] as const) {
      const result = await registerTransaction(deps, {
        sessionId: session.id,
        playerId: ana!.id,
        kind,
        method: 'cash',
        photoSha256: null,
      });
      expect(expectErr(result, 'PURCHASE_NOT_AVAILABLE').details).toEqual({ kind });
    }
  });

  it('rechaza partida inexistente, jugador ajeno o que ya se fue, y foto mal formada', async () => {
    const { deps, ana, beto, session } = await table();
    const outsider = (await seedPlayers(deps, ['Caro']))[0]!;
    const base = {
      sessionId: session.id,
      kind: 'buy_in',
      method: 'cash',
      photoSha256: null,
    } as const;
    expectErr(
      await registerTransaction(deps, { ...base, sessionId: 'x', playerId: ana.id }),
      'NOT_FOUND',
    );
    expectErr(
      await registerTransaction(deps, { ...base, playerId: outsider.id }),
      'PLAYER_NOT_IN_SESSION',
    );
    expectErr(
      await registerTransaction(deps, { ...base, playerId: ana.id, photoSha256: 'abc' }),
      'INVALID_INPUT',
    );
    unwrap(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: beto.id, finalChips: 0 }),
    );
    expectErr(
      await registerTransaction(deps, { ...base, playerId: beto.id }),
      'PLAYER_LEFT_SESSION',
    );
  });

  it('si la configuración guardada está dañada, core rechaza el monto', async () => {
    const { deps, ana, session } = await table();
    await deps.uow.run((repos) =>
      repos.sessions.update({ ...session, buyIn: { amount: 1.5, chips: 10 } }),
    );
    expectErr(
      await registerTransaction(deps, {
        sessionId: session.id,
        playerId: ana.id,
        kind: 'buy_in',
        method: 'cash',
        photoSha256: null,
      }),
      'INVALID_AMOUNT',
    );
  });

  it('solo con la partida abierta', async () => {
    const { deps, ana, beto, session } = await table();
    await buyAuthorized(deps, session, ana, pinFor(0));
    unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana.id]: 10_000, [beto.id]: 0 }, places: {} },
      }),
    );
    expectErr(
      await registerTransaction(deps, {
        sessionId: session.id,
        playerId: beto.id,
        kind: 'buy_in',
        method: 'cash',
        photoSha256: null,
      }),
      'SESSION_NOT_OPEN',
    );
  });
});

describe('foto, confirmación con PIN y autorización', () => {
  it('no se autoriza sin foto ni sin confirmación del jugador', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana, 'buy_in', null);
    expectErr(
      await authorizeTransaction(deps, { transactionId: transaction.id }),
      'TRANSACTION_MISSING_PHOTO',
    );
    unwrap(
      await attachTransactionPhoto(deps, { transactionId: transaction.id, photoSha256: PHOTO }),
    );
    expectErr(
      await authorizeTransaction(deps, { transactionId: transaction.id }),
      'TRANSACTION_NOT_CONFIRMED',
    );
    unwrap(
      await confirmTransactionWithPin(deps, { transactionId: transaction.id, pin: pinFor(0) }),
    );
    const authorized = unwrap(await authorizeTransaction(deps, { transactionId: transaction.id }));
    expect(transactionStatus(authorized)).toBe('authorized');
  });

  it('la foto debe ser un SHA-256', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana, 'buy_in', null);
    expectErr(
      await attachTransactionPhoto(deps, { transactionId: transaction.id, photoSha256: 'nope' }),
      'INVALID_INPUT',
    );
  });

  it('la confirmación la hace el jugador y queda auditada a su nombre', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana);
    const confirmed = unwrap(
      await confirmTransactionWithPin(deps, { transactionId: transaction.id, pin: pinFor(0) }),
    );
    expect(confirmed.confirmedAt).toBe(deps.clock.now());
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({
      action: 'transaction.confirm',
      actor: { kind: 'player', playerId: ana.id },
    });
  });

  it('el PIN de otro jugador no sirve y el fallo se guarda', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana);
    expectErr(
      await confirmTransactionWithPin(deps, { transactionId: transaction.id, pin: pinFor(1) }),
      'PIN_INVALID',
    );
    const stored = await deps.uow.run((repos) => repos.players.get(ana.id));
    expect(stored?.failedAttempts).toBe(1);
    const current = await deps.uow.run((repos) => repos.transactions.get(transaction.id));
    expect(current?.confirmedAt).toBeNull();
  });

  it('tras 5 fallos el jugador espera, aunque luego ponga el PIN bueno', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana);
    const confirm = (pin: string) =>
      confirmTransactionWithPin(deps, { transactionId: transaction.id, pin });
    for (let attempt = 0; attempt < 5; attempt += 1)
      expectErr(await confirm('0000'), 'PIN_INVALID');
    expectErr(await confirm(pinFor(0)), 'PIN_LOCKED');
    deps.clock.advance(30_000);
    unwrap(await confirm(pinFor(0)));
  });

  it('no se confirma dos veces', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana);
    unwrap(
      await confirmTransactionWithPin(deps, { transactionId: transaction.id, pin: pinFor(0) }),
    );
    expectErr(
      await confirmTransactionWithPin(deps, { transactionId: transaction.id, pin: pinFor(0) }),
      'TRANSACTION_ALREADY_CONFIRMED',
    );
  });

  it('no confirma un movimiento inexistente ni de un jugador que ya no existe', async () => {
    const { deps, ana, session } = await table();
    expectErr(
      await confirmTransactionWithPin(deps, { transactionId: 'x', pin: '1111' }),
      'NOT_FOUND',
    );
    const transaction = await register(deps, session, ana);
    await deps.uow.run((repos) =>
      repos.transactions.update({ ...transaction, playerId: 'fantasma' }),
    );
    expectErr(
      await confirmTransactionWithPin(deps, { transactionId: transaction.id, pin: '1111' }),
      'NOT_FOUND',
    );
  });
});

describe('rechazar y anular', () => {
  it('rechazar exige motivo y deja de bloquear al jugador', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana);
    expectErr(
      await rejectTransaction(deps, { transactionId: transaction.id, reason: ' ' }),
      'REASON_REQUIRED',
    );
    const rejected = unwrap(
      await rejectTransaction(deps, { transactionId: transaction.id, reason: 'Foto borrosa' }),
    );
    expect(transactionStatus(rejected)).toBe('rejected');
    unwrap(
      await recordPlayerLeft(deps, { sessionId: session.id, playerId: ana.id, finalChips: 0 }),
    );
  });

  it('solo se anula un movimiento autorizado, con motivo', async () => {
    const { deps, ana, session } = await table();
    const pendingOne = await register(deps, session, ana);
    expectErr(
      await voidTransaction(deps, { transactionId: pendingOne.id, reason: 'Error' }),
      'TRANSACTION_NOT_AUTHORIZED',
    );
    unwrap(await confirmTransactionWithPin(deps, { transactionId: pendingOne.id, pin: pinFor(0) }));
    unwrap(await authorizeTransaction(deps, { transactionId: pendingOne.id }));
    const voided = unwrap(
      await voidTransaction(deps, { transactionId: pendingOne.id, reason: 'Era de Beto' }),
    );
    expect(voided).toMatchObject({ reason: 'Era de Beto', voidedAt: deps.clock.now() });
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.at(-1)).toMatchObject({ action: 'transaction.void' });
  });

  it('nada se mueve con la partida en cierre', async () => {
    const { deps, ana, beto, session } = await table();
    const transaction = await buyAuthorized(deps, session, ana, pinFor(0));
    unwrap(
      await confirmSettlement(deps, {
        sessionId: session.id,
        outcome: { finalChips: { [ana.id]: 10_000, [beto.id]: 0 }, places: {} },
      }),
    );
    expectErr(
      await voidTransaction(deps, { transactionId: transaction.id, reason: 'Tarde' }),
      'SESSION_NOT_OPEN',
    );
    expectErr(await authorizeTransaction(deps, { transactionId: 'x' }), 'NOT_FOUND');
  });

  it('si la partida del movimiento no existe, es NOT_FOUND', async () => {
    const { deps, ana, session } = await table();
    const transaction = await register(deps, session, ana);
    await deps.uow.run((repos) => repos.transactions.update({ ...transaction, sessionId: 'x' }));
    expectErr(await authorizeTransaction(deps, { transactionId: transaction.id }), 'NOT_FOUND');
  });
});

describe('control en la mesa (docs/03, "Control en la mesa")', () => {
  it('una foto respalda un solo movimiento vigente', async () => {
    const { deps, ana, beto, session } = await table();
    const first = await register(deps, session, ana, 'buy_in', PHOTO);
    const reused = await registerTransaction(deps, {
      sessionId: session.id,
      playerId: beto.id,
      kind: 'buy_in',
      method: 'nequi',
      photoSha256: PHOTO,
    });
    expect(expectErr(reused, 'PHOTO_ALREADY_USED').details).toEqual({ transactionId: first.id });

    const later = await register(deps, session, beto, 'buy_in', null);
    expectErr(
      await attachTransactionPhoto(deps, { transactionId: later.id, photoSha256: PHOTO }),
      'PHOTO_ALREADY_USED',
    );
    // La misma foto otra vez en el mismo movimiento no es reusar.
    unwrap(await attachTransactionPhoto(deps, { transactionId: first.id, photoSha256: PHOTO }));
  });

  it('la foto de un movimiento rechazado o anulado sí se puede usar', async () => {
    const { deps, ana, beto, session } = await table();
    const first = await register(deps, session, ana, 'buy_in', PHOTO);
    unwrap(await rejectTransaction(deps, { transactionId: first.id, reason: 'Era de Beto' }));
    const second = await register(deps, session, beto, 'buy_in', PHOTO);
    expect(second.photoSha256).toBe(PHOTO);
  });

  it('BLOQUEADO es en todas las mesas', async () => {
    const { deps, ana, beto, session } = await table();
    const other = await openCashGame(deps, [ana, beto]);
    const stuck = await register(deps, session, ana);
    const elsewhere = await registerTransaction(deps, {
      sessionId: other.id,
      playerId: ana.id,
      kind: 'buy_in',
      method: 'cash',
      photoSha256: null,
    });
    expect(expectErr(elsewhere, 'PLAYER_BLOCKED').details).toEqual({
      playerId: ana.id,
      sessionId: session.id,
      transactionId: stuck.id,
    });
    // Beto no tiene nada pendiente; y en su propia mesa Ana sigue pudiendo registrar.
    await register(deps, other, beto);
    unwrap(await rejectTransaction(deps, { transactionId: stuck.id, reason: 'Duplicado' }));
    await register(deps, other, ana);
  });

  it('la entrada no se anula mientras haya recargas vigentes', async () => {
    const { deps, ana, session } = await table();
    const buyIn = await buyAuthorized(deps, session, ana, pinFor(0));
    const rebuy = await buyAuthorized(deps, session, ana, pinFor(0), 'rebuy');
    const blocked = await voidTransaction(deps, { transactionId: buyIn.id, reason: 'Error' });
    expect(expectErr(blocked, 'VOID_LATER_PURCHASES_FIRST').details).toEqual({
      transactionIds: [rebuy.id],
    });
    unwrap(await voidTransaction(deps, { transactionId: rebuy.id, reason: 'Error' }));
    unwrap(await voidTransaction(deps, { transactionId: buyIn.id, reason: 'Error' }));
  });
});
