import {
  addPlayerToSession,
  getSessionView,
  listPlayers,
  recordPlayerLeft,
  registerTransaction,
  voidTransaction,
  type Player,
  type SessionPlayerView,
  type SessionTransaction,
  type SessionView,
} from '@poker/application';
import {
  formatPesos,
  isUnresolved,
  transactionStatus,
  type PaymentMethod,
  type TransactionKind,
} from '@poker/core';
import { useCallback, useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import {
  formatWhen,
  KIND_LABEL,
  METHOD_LABEL,
  METHODS,
  SESSION_STATUS_LABEL,
  SESSION_TYPE_LABEL,
  transactionStep,
} from '../labels';
import { messageFor } from '../messages';
import { Button, ErrorText, groupThousands, NumberField, Section } from '../ui';
import { sortPlayers } from './players-screen';
import { ReasonForm } from './reason-form';
import { describeTransaction, TransactionFlow } from './transaction-flow';

/**
 * Qué puede comprar ahora un jugador: la entrada si todavía no tiene una que cuente o esté en camino;
 * si ya la tiene, la recarga (si la mesa la permite). `null` si nada.
 */
export function nextPurchase(view: SessionView, playerId: string): TransactionKind | null {
  const hasBuyIn = view.transactions.some((t) => {
    const status = transactionStatus(t);
    return (
      t.playerId === playerId && t.kind === 'buy_in' && status !== 'rejected' && status !== 'voided'
    );
  });
  if (!hasBuyIn) return 'buy_in';
  return view.session.rebuy === null ? null : 'rebuy';
}

type Panel =
  | { readonly kind: 'table' }
  | { readonly kind: 'player'; readonly playerId: string }
  | { readonly kind: 'method'; readonly playerId: string; readonly purchase: TransactionKind }
  | { readonly kind: 'flow'; readonly transactionId: string }
  | { readonly kind: 'leave'; readonly playerId: string }
  | { readonly kind: 'void'; readonly transactionId: string }
  | { readonly kind: 'add-player' };

export function SessionScreen({
  sessionId,
  onBack,
}: {
  readonly sessionId: string;
  readonly onBack: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [view, setView] = useState<SessionView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>({ kind: 'table' });
  const [notice, setNotice] = useState<string | null>(null);

  const apply = useCallback((result: Awaited<ReturnType<typeof getSessionView>>) => {
    if (result.ok) setView(result.value);
    else setLoadError(messageFor(result.error));
  }, []);

  const reload = useCallback(async () => {
    apply(await getSessionView(deps, sessionId));
  }, [apply, deps, sessionId]);

  useEffect(() => {
    let active = true;
    void getSessionView(deps, sessionId).then((result) => {
      if (active) apply(result);
    });
    return () => {
      active = false;
    };
  }, [apply, deps, sessionId]);

  if (loadError !== null) return <ErrorText message={loadError} />;
  if (view === null) {
    return (
      <p role="status" className="text-emerald-300">
        Cargando la mesa…
      </p>
    );
  }

  const backToTable = (message: string | null): void => {
    setNotice(message);
    setPanel({ kind: 'table' });
    void reload();
  };
  const nameOf = (playerId: string): string =>
    view.players.find((p) => p.player.id === playerId)?.player.name ?? '¿?';
  const open = view.session.status === 'open';

  switch (panel.kind) {
    case 'player': {
      const seat = view.players.find((p) => p.player.id === panel.playerId);
      if (seat === undefined) throw new Error(`Jugador ${panel.playerId} no está en la mesa`);
      return (
        <PlayerPanel
          view={view}
          seat={seat}
          onBuy={(purchase) => {
            setPanel({ kind: 'method', playerId: seat.player.id, purchase });
          }}
          onContinue={(transactionId) => {
            setPanel({ kind: 'flow', transactionId });
          }}
          onLeave={() => {
            setPanel({ kind: 'leave', playerId: seat.player.id });
          }}
          onBack={() => {
            backToTable(null);
          }}
        />
      );
    }
    case 'method':
      return (
        <MethodPicker
          title={`${nameOf(panel.playerId)}: ${KIND_LABEL[panel.purchase].toLowerCase()} de ${formatPesos(
            (panel.purchase === 'buy_in'
              ? view.session.buyIn
              : (view.session.rebuy ?? view.session.buyIn)
            ).amount,
          )}`}
          onPick={async (method) => {
            const result = await registerTransaction(deps, {
              sessionId,
              playerId: panel.playerId,
              kind: panel.purchase,
              method,
              photoSha256: null,
            });
            if (!result.ok) return messageFor(result.error);
            await reload();
            setPanel({ kind: 'flow', transactionId: result.value.id });
            return null;
          }}
          onCancel={() => {
            setPanel({ kind: 'player', playerId: panel.playerId });
          }}
        />
      );
    case 'flow': {
      const transaction = view.transactions.find((t) => t.id === panel.transactionId);
      if (transaction === undefined) throw new Error(`Movimiento ${panel.transactionId} no existe`);
      return (
        <TransactionFlow
          transaction={transaction}
          playerName={nameOf(transaction.playerId)}
          onFinished={backToTable}
          onLeave={() => {
            backToTable(
              `${nameOf(transaction.playerId)} queda BLOQUEADO hasta resolver su movimiento.`,
            );
          }}
        />
      );
    }
    case 'leave':
      return (
        <LeaveForm
          name={nameOf(panel.playerId)}
          onConfirm={async (finalChips) => {
            const result = await recordPlayerLeft(deps, {
              sessionId,
              playerId: panel.playerId,
              finalChips,
            });
            if (!result.ok) return messageFor(result.error);
            backToTable(
              `${nameOf(panel.playerId)} se fue con ${groupThousands(finalChips)} fichas. Se le paga al cierre.`,
            );
            return null;
          }}
          onCancel={() => {
            setPanel({ kind: 'player', playerId: panel.playerId });
          }}
        />
      );
    case 'void': {
      const transaction = view.transactions.find((t) => t.id === panel.transactionId);
      if (transaction === undefined) throw new Error(`Movimiento ${panel.transactionId} no existe`);
      return (
        <ReasonForm
          title={`Anular: ${nameOf(transaction.playerId)}`}
          detail={`${describeTransaction(transaction)}. Deja de contar para la plata; queda en el historial con el motivo.`}
          confirmLabel="Anular el movimiento"
          onCancel={() => {
            backToTable(null);
          }}
          onConfirm={async (reason) => {
            const result = await voidTransaction(deps, { transactionId: transaction.id, reason });
            if (!result.ok) return messageFor(result.error);
            backToTable('Movimiento anulado.');
            return null;
          }}
        />
      );
    }
    case 'add-player':
      return (
        <AddPlayer
          seated={view.players.map((p) => p.player.id)}
          onAdd={async (playerId) => {
            const result = await addPlayerToSession(deps, { sessionId, playerId });
            if (!result.ok) return messageFor(result.error);
            await reload();
            setNotice(null);
            setPanel({ kind: 'player', playerId });
            return null;
          }}
          onCancel={() => {
            backToTable(null);
          }}
        />
      );
    case 'table':
      break;
  }

  const unresolved = view.transactions.filter(isUnresolved);
  const authorized = view.transactions.filter((t) => transactionStatus(t) === 'authorized');

  return (
    <div className="flex flex-col gap-4">
      <Button variant="secondary" onClick={onBack}>
        ← Mesas
      </Button>
      <header className="rounded-2xl bg-emerald-800 p-4">
        <p className="text-sm text-emerald-200">
          {SESSION_TYPE_LABEL[view.session.type]} · {formatWhen(view.session.createdAt)} ·{' '}
          {SESSION_STATUS_LABEL[view.session.status]}
        </p>
        <p className="text-3xl font-bold">{formatPesos(view.pot)}</p>
        <p className="text-sm text-emerald-200">
          En la mesa (autorizado). Cuota de la casa: {formatPesos(view.session.houseFee)}.
        </p>
      </header>
      {notice === null ? null : (
        <p role="status" className="rounded-xl bg-emerald-700 px-3 py-2 text-sm font-medium">
          {notice}
        </p>
      )}

      {unresolved.length === 0 ? null : (
        <Section title={`Por resolver (${String(unresolved.length)})`}>
          <ul className="flex flex-col gap-2">
            {unresolved.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPanel({ kind: 'flow', transactionId: t.id });
                  }}
                  className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl bg-amber-300 px-3 text-left text-amber-950"
                >
                  <span>
                    <span className="font-semibold">{nameOf(t.playerId)}</span> ·{' '}
                    {KIND_LABEL[t.kind]} {formatPesos(t.amount)}
                  </span>
                  <span className="text-sm">{transactionStep(t)} →</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={`Jugadores (${String(view.players.length)})`}>
        <ul className="flex flex-col divide-y divide-emerald-800">
          {view.players.map((p) => (
            <li key={p.player.id}>
              <button
                type="button"
                disabled={!open}
                onClick={() => {
                  setNotice(null);
                  setPanel({ kind: 'player', playerId: p.player.id });
                }}
                className="flex min-h-14 w-full items-center justify-between gap-2 py-2 text-left"
              >
                <span className="flex items-center gap-2">
                  <span className="text-xs text-emerald-400">{p.seat.seat}</span>
                  <span className="font-medium">{p.player.name}</span>
                  <SeatBadge seat={p} />
                </span>
                <span className="text-right text-sm">
                  {formatPesos(p.paidIn)}
                  <br />
                  <span className="text-emerald-400">{groupThousands(p.chipsBought)} fichas</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {open ? (
          <div className="pt-3">
            <Button
              variant="secondary"
              onClick={() => {
                setNotice(null);
                setPanel({ kind: 'add-player' });
              }}
            >
              Sentar a otro jugador
            </Button>
          </div>
        ) : null}
      </Section>

      <Section title="Movimientos">
        {view.transactions.length === 0 ? (
          <p className="text-sm text-emerald-300">
            Todavía no hay movimientos. Toca un jugador para registrar su entrada.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-emerald-800">
            {[...view.transactions].reverse().map((t) => (
              <TransactionRow
                key={t.id}
                transaction={t}
                name={nameOf(t.playerId)}
                canVoid={open && authorized.includes(t)}
                onVoid={() => {
                  setNotice(null);
                  setPanel({ kind: 'void', transactionId: t.id });
                }}
              />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function SeatBadge({ seat }: { readonly seat: SessionPlayerView }): React.JSX.Element | null {
  if (seat.blocked) {
    return (
      <span className="rounded-md bg-red-500 px-2 py-0.5 text-xs font-bold text-white">
        BLOQUEADO
      </span>
    );
  }
  if (seat.seat.leftAt !== null) {
    return (
      <span className="rounded-md bg-emerald-950 px-2 py-0.5 text-xs text-emerald-300">
        Se fue · {groupThousands(seat.seat.finalChips ?? 0)} fichas
      </span>
    );
  }
  return null;
}

function TransactionRow({
  transaction,
  name,
  canVoid,
  onVoid,
}: {
  readonly transaction: SessionTransaction;
  readonly name: string;
  readonly canVoid: boolean;
  readonly onVoid: () => void;
}): React.JSX.Element {
  const status = transactionStatus(transaction);
  const struck = status === 'rejected' || status === 'voided';
  return (
    <li className="flex items-center justify-between gap-2 py-2 text-sm">
      <span className={struck ? 'text-emerald-500 line-through' : ''}>
        {formatWhen(transaction.createdAt)} · {name} · {KIND_LABEL[transaction.kind]}{' '}
        {formatPesos(transaction.amount)} · {METHOD_LABEL[transaction.method]}
        <br />
        <span className="text-emerald-400">
          {transactionStep(transaction)}
          {transaction.reason === null ? '' : `: ${transaction.reason}`}
        </span>
      </span>
      {canVoid ? (
        <button
          type="button"
          onClick={onVoid}
          className="min-h-10 rounded-lg border border-red-400 px-3 text-red-300"
        >
          Anular
        </button>
      ) : null}
    </li>
  );
}

function PlayerPanel({
  view,
  seat,
  onBuy,
  onContinue,
  onLeave,
  onBack,
}: {
  readonly view: SessionView;
  readonly seat: SessionPlayerView;
  readonly onBuy: (purchase: TransactionKind) => void;
  readonly onContinue: (transactionId: string) => void;
  readonly onLeave: () => void;
  readonly onBack: () => void;
}): React.JSX.Element {
  const name = seat.player.name;
  const pending = view.transactions.find((t) => t.playerId === seat.player.id && isUnresolved(t));
  const purchase = nextPurchase(view, seat.player.id);
  const left = seat.seat.leftAt !== null;

  return (
    <div className="flex flex-col gap-4">
      <Section title={name}>
        <p className="mb-4 text-sm text-emerald-200">
          Puesto {seat.seat.seat}. Ha puesto {formatPesos(seat.paidIn)} (
          {groupThousands(seat.chipsBought)} fichas).
        </p>
        <div className="flex flex-col gap-3">
          {left ? (
            <p className="text-sm text-emerald-300">
              Se fue con {groupThousands(seat.seat.finalChips ?? 0)} fichas. Se le paga al cierre.
            </p>
          ) : pending !== undefined ? (
            <>
              <p className="text-sm font-semibold text-red-300">
                BLOQUEADO: tiene un movimiento sin resolver ({transactionStep(pending)}).
              </p>
              <Button
                onClick={() => {
                  onContinue(pending.id);
                }}
              >
                Resolver su {KIND_LABEL[pending.kind].toLowerCase()}
              </Button>
            </>
          ) : (
            <>
              {purchase === null ? (
                <p className="text-sm text-emerald-300">Esta mesa no permite recargas.</p>
              ) : (
                <Button
                  onClick={() => {
                    onBuy(purchase);
                  }}
                >
                  {KIND_LABEL[purchase]} de{' '}
                  {formatPesos(
                    (purchase === 'buy_in'
                      ? view.session.buyIn
                      : (view.session.rebuy ?? view.session.buyIn)
                    ).amount,
                  )}
                </Button>
              )}
              <Button variant="secondary" onClick={onLeave}>
                Se va de la mesa
              </Button>
            </>
          )}
        </div>
      </Section>
      <Button variant="secondary" onClick={onBack}>
        ← La mesa
      </Button>
    </div>
  );
}

function MethodPicker({
  title,
  onPick,
  onCancel,
}: {
  readonly title: string;
  readonly onPick: (method: PaymentMethod) => Promise<string | null>;
  readonly onCancel: () => void;
}): React.JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Section title={title}>
      <p className="mb-3 text-sm text-emerald-200">¿Cómo pagó?</p>
      <div className="grid grid-cols-2 gap-3">
        {METHODS.map((method) => (
          <button
            key={method}
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onPick(method).then((failure) => {
                setBusy(false);
                setError(failure);
              });
            }}
            className="min-h-16 rounded-2xl bg-emerald-700 text-lg font-semibold active:bg-emerald-600 disabled:opacity-50"
          >
            {METHOD_LABEL[method]}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3 pt-3">
        <ErrorText message={error} />
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </Section>
  );
}

function LeaveForm({
  name,
  onConfirm,
  onCancel,
}: {
  readonly name: string;
  readonly onConfirm: (finalChips: number) => Promise<string | null>;
  readonly onCancel: () => void;
}): React.JSX.Element {
  const [chips, setChips] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Section title={`${name} se va`}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (chips === null) {
            setError('Cuenta sus fichas y escríbelas (0 si no le quedó nada).');
            return;
          }
          void onConfirm(chips).then(setError);
        }}
      >
        <p className="text-sm text-emerald-200">
          Cuenta sus fichas delante de él. Recoge las fichas: se le paga al cierre de la noche.
        </p>
        <NumberField
          label="Fichas con las que se va"
          prefix=""
          value={chips}
          onChange={(value) => {
            setChips(value);
            setError(null);
          }}
        />
        <ErrorText message={error} />
        <Button type="submit">Anotar las fichas</Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </form>
    </Section>
  );
}

function AddPlayer({
  seated,
  onAdd,
  onCancel,
}: {
  readonly seated: readonly string[];
  readonly onAdd: (playerId: string) => Promise<string | null>;
  readonly onCancel: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void listPlayers(deps).then((all) => {
      if (active) setPlayers(sortPlayers(all.filter((p) => p.active && !seated.includes(p.id))));
    });
    return () => {
      active = false;
    };
  }, [deps, seated]);

  return (
    <Section title="Sentar a otro jugador">
      <p className="mb-3 text-sm text-emerald-200">Llega tarde: se sienta al final del orden.</p>
      {players === null ? null : players.length === 0 ? (
        <p className="text-sm text-amber-300">
          Todos los jugadores activos ya están en la mesa. Para uno nuevo, agrégalo en Jugadores.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {players.map((player) => (
            <li key={player.id}>
              <Button
                variant="secondary"
                onClick={() => {
                  void onAdd(player.id).then(setError);
                }}
              >
                {player.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-3 pt-3">
        <ErrorText message={error} />
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </Section>
  );
}
