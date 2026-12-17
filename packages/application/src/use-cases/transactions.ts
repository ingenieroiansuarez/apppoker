import {
  attachPhoto,
  authorizeTransaction as authorizeCore,
  authorizeWithoutProof,
  confirmTransaction,
  createTransaction,
  err,
  isSha256Hex,
  isUnresolved,
  ok,
  rejectTransaction as rejectCore,
  requireOpen,
  transactionStatus,
  voidTransaction as voidCore,
  type DomainError,
  type PaymentMethod,
  type Result,
  type Transaction,
  type TransactionKind,
} from '@poker/core';
import { appError } from '../errors';
import type { Session, SessionTransaction } from '../model';
import { checkPin } from '../pin';
import type { Dependencies } from '../ports';
import { loadSessionPlayer } from './sessions';
import {
  audit,
  BANKER,
  inTransaction,
  loadSession,
  notFound,
  type AppResult,
  type Tx,
} from './support';

function purchaseFor(session: Session, kind: TransactionKind) {
  switch (kind) {
    case 'buy_in':
      return session.buyIn;
    case 'rebuy':
      return session.rebuy;
    case 'add_on':
      return session.addOn;
  }
}

export interface RegisterTransactionInput {
  readonly sessionId: string;
  readonly playerId: string;
  readonly kind: TransactionKind;
  readonly method: PaymentMethod;
  /** SHA-256 de la foto, si ya se tomó. */
  readonly photoSha256: string | null;
}

/**
 * El banquero registra una entrada, recarga o add-on. Monto y fichas salen de la configuración de la
 * partida. Queda pendiente hasta tener foto y la confirmación del jugador; en una mesa sencilla queda
 * autorizado de una vez.
 */
export function registerTransaction(
  deps: Dependencies,
  input: RegisterTransactionInput,
): Promise<AppResult<SessionTransaction>> {
  return inTransaction(deps, async (tx) => {
    const session = await loadSession(tx, input.sessionId);
    if (!session.ok) return session;
    const open = requireOpen(session.value.status);
    if (!open.ok) return open;
    const seated = await loadSessionPlayer(tx, input.sessionId, input.playerId);
    if (!seated.ok) return seated;
    if (seated.value.leftAt !== null) {
      return err(appError('PLAYER_LEFT_SESSION', { playerId: input.playerId }));
    }
    if (input.photoSha256 !== null && !isSha256Hex(input.photoSha256)) {
      return err(appError('INVALID_INPUT', { field: 'photoSha256' }));
    }
    const blocked = await blockedElsewhere(tx, input.playerId, input.sessionId);
    if (!blocked.ok) return blocked;
    if (input.photoSha256 !== null) {
      const unused = await requireUnusedPhoto(tx, input.photoSha256, null);
      if (!unused.ok) return unused;
    }
    const purchase = purchaseFor(session.value, input.kind);
    if (purchase === null) {
      return err(appError('PURCHASE_NOT_AVAILABLE', { kind: input.kind }));
    }
    const existing = await tx.repos.transactions.listBySession(input.sessionId);
    const hasBuyIn = existing.some(
      (t) => t.playerId === input.playerId && t.kind === 'buy_in' && isCurrent(t),
    );
    if (input.kind === 'buy_in' && hasBuyIn) {
      return err(
        appError('PURCHASE_NOT_AVAILABLE', { kind: 'buy_in', reason: 'already_bought_in' }),
      );
    }
    if (input.kind !== 'buy_in' && !hasBuyIn) {
      return err(appError('PURCHASE_NOT_AVAILABLE', { kind: input.kind, reason: 'no_buy_in' }));
    }

    const created = createTransaction({
      id: deps.ids.next(),
      playerId: input.playerId,
      kind: input.kind,
      amount: purchase.amount,
      chips: purchase.chips,
      method: input.method,
      photoSha256: input.photoSha256,
      createdAt: tx.now,
    });
    if (!created.ok) return created;
    const transaction: SessionTransaction = { ...created.value, sessionId: input.sessionId };
    await tx.repos.transactions.insert(transaction);
    await audit(tx, BANKER, 'transaction.create', entity(transaction), null, transaction);
    if (!session.value.simple) return ok(transaction);

    // Mesa sencilla (docs/03): el banquero autoriza de una vez, sin foto ni PIN.
    const authorized = authorizeWithoutProof(transaction, tx.now);
    if (!authorized.ok) return authorized;
    const updated: SessionTransaction = { ...authorized.value, sessionId: input.sessionId };
    await tx.repos.transactions.update(updated);
    await audit(tx, BANKER, 'transaction.authorize', entity(updated), transaction, updated);
    return ok(updated);
  });
}

/** Lo rechazado y lo anulado ya no cuenta: su foto se puede volver a usar (docs/03). */
const isCurrent = (t: Transaction) => !['rejected', 'voided'].includes(transactionStatus(t));

/** BLOQUEADO es en todas las mesas: un movimiento sin resolver en otra mesa impide comprar aquí. */
async function blockedElsewhere(
  tx: Tx,
  playerId: string,
  sessionId: string,
): Promise<AppResult<void>> {
  const mine = await tx.repos.transactions.listByPlayer(playerId);
  const stuck = mine.find((t) => t.sessionId !== sessionId && isUnresolved(t));
  return stuck === undefined
    ? ok(undefined)
    : err(
        appError('PLAYER_BLOCKED', {
          playerId,
          sessionId: stuck.sessionId,
          transactionId: stuck.id,
        }),
      );
}

/** Una foto respalda un solo movimiento vigente (docs/03, "Control en la mesa"). */
async function requireUnusedPhoto(
  tx: Tx,
  photoSha256: string,
  ownId: string | null,
): Promise<AppResult<void>> {
  const users = await tx.repos.transactions.listByPhoto(photoSha256);
  const other = users.find((t) => t.id !== ownId && isCurrent(t));
  return other === undefined
    ? ok(undefined)
    : err(appError('PHOTO_ALREADY_USED', { transactionId: other.id }));
}

const entity = (transaction: SessionTransaction) => ({ type: 'transaction', id: transaction.id });

/** Carga un movimiento de una partida abierta. */
async function loadOpenTransaction(
  tx: Tx,
  transactionId: string,
): Promise<AppResult<SessionTransaction>> {
  const transaction = await tx.repos.transactions.get(transactionId);
  if (transaction === null) return notFound('transaction', transactionId);
  const session = await loadSession(tx, transaction.sessionId);
  if (!session.ok) return session;
  const open = requireOpen(session.value.status);
  if (!open.ok) return open;
  return ok(transaction);
}

/** Aplica una transición de `core`, la guarda y la audita. */
function transition(
  deps: Dependencies,
  transactionId: string,
  action: string,
  apply: (transaction: Transaction, now: number) => Result<Transaction, DomainError>,
  guard: (tx: Tx, transaction: SessionTransaction) => Promise<AppResult<void>> = () =>
    Promise.resolve(ok(undefined)),
): Promise<AppResult<SessionTransaction>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadOpenTransaction(tx, transactionId);
    if (!loaded.ok) return loaded;
    const allowed = await guard(tx, loaded.value);
    if (!allowed.ok) return allowed;
    const applied = apply(loaded.value, tx.now);
    if (!applied.ok) return applied;
    const updated: SessionTransaction = { ...applied.value, sessionId: loaded.value.sessionId };
    await tx.repos.transactions.update(updated);
    await audit(tx, BANKER, action, entity(updated), loaded.value, updated);
    return ok(updated);
  });
}

export function attachTransactionPhoto(
  deps: Dependencies,
  input: { readonly transactionId: string; readonly photoSha256: string },
): Promise<AppResult<SessionTransaction>> {
  if (!isSha256Hex(input.photoSha256)) {
    return Promise.resolve(err(appError('INVALID_INPUT', { field: 'photoSha256' })));
  }
  return transition(
    deps,
    input.transactionId,
    'transaction.attach_photo',
    (t) => attachPhoto(t, input.photoSha256),
    (tx, t) => requireUnusedPhoto(tx, input.photoSha256, t.id),
  );
}

/**
 * El jugador confirma su movimiento tecleando su PIN en el celular del banquero.
 * Un intento fallido se guarda aunque la confirmación no se haga.
 */
export function confirmTransactionWithPin(
  deps: Dependencies,
  input: { readonly transactionId: string; readonly pin: string },
): Promise<AppResult<SessionTransaction>> {
  return inTransaction(deps, async (tx) => {
    const loaded = await loadOpenTransaction(tx, input.transactionId);
    if (!loaded.ok) return loaded;
    const player = await tx.repos.players.get(loaded.value.playerId);
    if (player === null) return notFound('player', loaded.value.playerId);

    const check = await checkPin(player, input.pin, deps.pins, tx.now);
    await tx.repos.players.update({ ...player, ...check.lock });
    if (!check.result.ok) return check.result;

    const confirmed = confirmTransaction(loaded.value, tx.now);
    if (!confirmed.ok) return confirmed;
    const updated: SessionTransaction = { ...confirmed.value, sessionId: loaded.value.sessionId };
    await tx.repos.transactions.update(updated);
    await audit(
      tx,
      { kind: 'player', playerId: player.id },
      'transaction.confirm',
      entity(updated),
      loaded.value,
      updated,
    );
    return ok(updated);
  });
}

/** El banquero verificó que la plata llegó. `core` exige foto y confirmación. */
export function authorizeTransaction(
  deps: Dependencies,
  input: { readonly transactionId: string },
): Promise<AppResult<SessionTransaction>> {
  return transition(deps, input.transactionId, 'transaction.authorize', authorizeCore);
}

export function rejectTransaction(
  deps: Dependencies,
  input: { readonly transactionId: string; readonly reason: string },
): Promise<AppResult<SessionTransaction>> {
  return transition(deps, input.transactionId, 'transaction.reject', (t, now) =>
    rejectCore(t, now, input.reason),
  );
}

/** Anula un movimiento autorizado mal registrado, solo con la partida abierta (docs/03 v2). */
export function voidTransaction(
  deps: Dependencies,
  input: { readonly transactionId: string; readonly reason: string },
): Promise<AppResult<SessionTransaction>> {
  return transition(
    deps,
    input.transactionId,
    'transaction.void',
    (t, now) => voidCore(t, now, input.reason),
    laterPurchasesFirst,
  );
}

/** La entrada no se anula mientras haya recargas o add-ons vigentes de ese jugador (docs/03). */
async function laterPurchasesFirst(
  tx: Tx,
  transaction: SessionTransaction,
): Promise<AppResult<void>> {
  if (transaction.kind !== 'buy_in') return ok(undefined);
  const all = await tx.repos.transactions.listBySession(transaction.sessionId);
  const later = all.filter(
    (t) => t.playerId === transaction.playerId && t.kind !== 'buy_in' && isCurrent(t),
  );
  return later.length === 0
    ? ok(undefined)
    : err(appError('VOID_LATER_PURCHASES_FIRST', { transactionIds: later.map((t) => t.id) }));
}
