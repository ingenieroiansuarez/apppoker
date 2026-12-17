import {
  addNumberedPlayer,
  addPlayerToSession,
  getSessionView,
  getSettings,
  listPlayers,
  numberedName,
  recordPlayerLeft,
  registerTransaction,
  undoPlayerLeft,
  updatePlayer,
  voidTransaction,
  type BankAccounts,
  type Player,
  type Purchase,
  type SessionPlayerView,
  type SessionTransaction,
  type SessionView,
} from '@poker/application';
import {
  chipsInPlay,
  formatPesos,
  reconcileAccounts,
  isUnresolved,
  transactionStatus,
  type PaymentMethod,
  type TransactionKind,
} from '@poker/core';
import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { Icon, type IconName } from '../brand';
import { haptic } from '../haptics';
import { ease, spring } from '../motion-tokens';
import { useContacts } from '../contacts';
import { BACK_LEVEL, useBackHandler } from '../back-button';
import { useKeepAwake } from '../keep-awake';
import { tapsHeld, useScreenChange } from '../screen-change';
import { useDeps } from '../deps-context';
import {
  formatTime,
  formatWhen,
  KIND_LABEL,
  METHOD_LABEL,
  METHODS,
  SESSION_STATUS_LABEL,
  SESSION_TYPE_LABEL,
  transactionStep,
} from '../labels';
import { messageFor } from '../messages';
import {
  BackButton,
  Badge,
  Button,
  ChipAvatar,
  ErrorText,
  groupThousands,
  Money,
  NumberField,
  runBusy,
  Section,
  Toast,
  TextField,
} from '../ui';
import { sortPlayers } from './players-screen';
import { ClockScreen, ClockSummary } from './clock-screen';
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
  | { readonly kind: 'flow'; readonly transactionId: string }
  | { readonly kind: 'leave'; readonly playerId: string }
  | { readonly kind: 'undo-leave'; readonly playerId: string }
  | { readonly kind: 'void'; readonly transactionId: string }
  | { readonly kind: 'add-player' }
  | { readonly kind: 'clock' };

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
  useScreenChange(panel);
  // La profundidad del panel que se ve: ir más adentro entra desde la derecha, volver desde la izquierda.
  const depth = panelDepth(panel);
  const [slide, setSlide] = useState<{ readonly depth: number; readonly direction: 1 | -1 }>({
    depth,
    direction: 1,
  });
  if (slide.depth !== depth) setSlide({ depth, direction: depth > slide.depth ? 1 : -1 });
  // La última compra anotada: sus fichas vuelan del puesto al pozo al volver a la mesa.
  const [flight, setFlight] = useState<{ readonly playerId: string; readonly id: number } | null>(
    null,
  );
  // Atrás: de un formulario del jugador a su ficha; de lo demás, a la mesa. En la mesa lo atiende la
  // lista de mesas. Un movimiento a medias lo atiende su propio flujo.
  useBackHandler(
    BACK_LEVEL.table,
    panel.kind === 'table'
      ? null
      : () => {
          setPanel(
            panel.kind === 'leave' || panel.kind === 'undo-leave'
              ? { kind: 'player', playerId: panel.playerId }
              : { kind: 'table' },
          );
        },
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [seating, setSeating] = useState(false);
  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);
  const [accounts, setAccounts] = useState<BankAccounts | null>(null);
  useKeepAwake(view?.session.status === 'open');
  useEffect(() => {
    let active = true;
    void getSettings(deps).then((settings) => {
      if (active) setAccounts(settings.accounts);
    });
    return () => {
      active = false;
    };
  }, [deps]);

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
      <p role="status" className="text-ink-300">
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
  const simple = view.session.simple;

  /** Registra la compra con el medio escogido; en la mesa sencilla queda autorizada de una vez. */
  const buy = async (
    playerId: string,
    purchase: TransactionKind,
    method: PaymentMethod,
  ): Promise<string | null> => {
    const result = await registerTransaction(deps, {
      sessionId,
      playerId,
      kind: purchase,
      method,
      photoSha256: null,
    });
    if (!result.ok) return messageFor(result.error);
    if (simple) {
      // Mesa sencilla: queda autorizada de una vez (docs/03).
      setFlight({ playerId, id: Date.now() });
      backToTable(
        `${nameOf(playerId)}: ${KIND_LABEL[purchase].toLowerCase()} anotada. Entrégale ${groupThousands(result.value.chips)} fichas.`,
      );
      return null;
    }
    await reload();
    setPanel({ kind: 'flow', transactionId: result.value.id });
    return null;
  };

  const content = ((): React.JSX.Element => {
    switch (panel.kind) {
      case 'player': {
        const seat = view.players.find((p) => p.player.id === panel.playerId);
        if (seat === undefined) throw new Error(`Jugador ${panel.playerId} no está en la mesa`);
        return (
          <PlayerPanel
            view={view}
            seat={seat}
            onRename={async (name, phone) => {
              const result = await updatePlayer(deps, { playerId: seat.player.id, name, phone });
              if (!result.ok) return messageFor(result.error);
              await reload();
              return null;
            }}
            accounts={accounts}
            onBuy={(purchase, method) => buy(seat.player.id, purchase, method)}
            onContinue={(transactionId) => {
              setPanel({ kind: 'flow', transactionId });
            }}
            onLeave={() => {
              setPanel({ kind: 'leave', playerId: seat.player.id });
            }}
            onUndoLeave={() => {
              setPanel({ kind: 'undo-leave', playerId: seat.player.id });
            }}
            onBack={() => {
              backToTable(null);
            }}
          />
        );
      }
      case 'flow': {
        const transaction = view.transactions.find((t) => t.id === panel.transactionId);
        if (transaction === undefined)
          throw new Error(`Movimiento ${panel.transactionId} no existe`);
        return (
          <TransactionFlow
            transaction={transaction}
            playerName={nameOf(transaction.playerId)}
            onFinished={(message) => {
              setFlight({ playerId: transaction.playerId, id: Date.now() });
              backToTable(message);
            }}
            onLeave={() => {
              backToTable(
                `${nameOf(transaction.playerId)} queda en BLOQUEO hasta resolver su movimiento.`,
              );
            }}
          />
        );
      }
      case 'leave':
        return (
          <LeaveForm
            name={nameOf(panel.playerId)}
            max={chipsInPlay(
              view.transactions,
              view.players.flatMap((p) => (p.seat.leftAt === null ? [] : [p.seat.finalChips ?? 0])),
            )}
            buyIn={view.session.buyIn}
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
      case 'undo-leave':
        return (
          <ReasonForm
            title={`Corregir la salida: ${nameOf(panel.playerId)}`}
            detail="Vuelve a la mesa y anotas otra vez sus fichas. La salida anterior queda en el historial con el motivo."
            confirmLabel="Corregir la salida"
            onCancel={() => {
              setPanel({ kind: 'player', playerId: panel.playerId });
            }}
            onConfirm={async (reason) => {
              const result = await undoPlayerLeft(deps, {
                sessionId,
                playerId: panel.playerId,
                reason,
              });
              if (!result.ok) return messageFor(result.error);
              await reload();
              setPanel({ kind: 'player', playerId: panel.playerId });
              return null;
            }}
          />
        );
      case 'void': {
        const transaction = view.transactions.find((t) => t.id === panel.transactionId);
        if (transaction === undefined)
          throw new Error(`Movimiento ${panel.transactionId} no existe`);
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
      case 'clock':
        return (
          <ClockScreen
            sessionId={sessionId}
            buyInChips={view.session.buyIn.chips}
            onBack={() => {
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
        <BackButton label="Mesas" onBack={onBack} />
        <PokerTable
          view={view}
          flight={flight}
          onSeat={
            open
              ? (playerId) => {
                  setNotice(null);
                  setPanel({ kind: 'player', playerId });
                }
              : undefined
          }
        />
        <ClockSummary
          sessionId={sessionId}
          open={open}
          onOpen={() => {
            setNotice(null);
            setPanel({ kind: 'clock' });
          }}
        />
        <Toast
          text={notice}
          tone={notice?.includes('BLOQUEO') === true ? 'warn' : 'ok'}
          onDone={clearNotice}
        />

        {unresolved.length === 0 ? null : (
          <Section
            title={`Por resolver (${String(unresolved.length)})`}
            aside={<Badge tone="blocked">BLOQUEO</Badge>}
          >
            <ul className="flex flex-col gap-2">
              {unresolved.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPanel({ kind: 'flow', transactionId: t.id });
                    }}
                    className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-chip-500/50 bg-gradient-to-r from-chip-900/80 to-ink-850 px-3 text-left transition-transform active:scale-[0.98]"
                  >
                    <ChipAvatar name={nameOf(t.playerId)} size={36} blocked />
                    <span className="min-w-0 flex-1">
                      <span className="font-bold text-ivory-50">{nameOf(t.playerId)}</span> ·{' '}
                      <span className="text-ivory-300">
                        {KIND_LABEL[t.kind]} {formatPesos(t.amount)}
                      </span>
                      <br />
                      <span className="text-sm font-semibold text-chip-300">
                        {transactionStep(t)} →
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <LiveCount view={view} />

        <Section title={`Jugadores (${String(view.players.length)})`}>
          <ul className="flex flex-col gap-2">
            {view.players.map((p) => (
              <li key={p.player.id}>
                <button
                  type="button"
                  disabled={!open}
                  onClick={() => {
                    setNotice(null);
                    setPanel({ kind: 'player', playerId: p.player.id });
                  }}
                  className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-ink-850 px-3 py-2 text-left transition-transform enabled:active:scale-[0.98]"
                >
                  {/* Si el nombre ya es "Jugador N", el número solo lo oye TalkBack: la ficha lo muestra. */}
                  <span
                    className={
                      simple && p.player.name === numberedName(p.seat.seat)
                        ? 'sr-only'
                        : 'w-4 text-center text-xs font-bold text-ink-400 tabular'
                    }
                  >
                    {p.seat.seat}
                  </span>
                  <ChipAvatar
                    name={p.player.name}
                    size={38}
                    blocked={p.blocked}
                    faded={p.seat.leftAt !== null}
                  />
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="max-w-full truncate font-bold text-ivory-50">
                      {p.player.name}
                    </span>
                    <SeatBadge seat={p} />
                  </span>
                  <span className="text-right text-sm">
                    <span className="font-display font-bold text-ivory-50 tabular">
                      {formatPesos(p.paidIn)}
                    </span>
                    <br />
                    <span className="text-ink-400">{groupThousands(p.chipsBought)} fichas</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {open ? (
            <div className="pt-3">
              <Button
                variant="secondary"
                icon="plus"
                onClick={() => {
                  if (!simple) {
                    setNotice(null);
                    setPanel({ kind: 'add-player' });
                    return;
                  }
                  // Un doble toque no sienta a dos: nada se borra, quedarían para siempre.
                  void runBusy(setSeating, setNotice, async () => {
                    const result = await addNumberedPlayer(deps, { sessionId });
                    await reload();
                    return result.ok
                      ? `Se sentó ${numberedName(result.value.seat)}.`
                      : messageFor(result.error);
                  });
                }}
                disabled={seating}
              >
                Sentar a otro jugador
              </Button>
            </div>
          ) : null}
        </Section>

        <Section title="Movimientos">
          {view.transactions.length === 0 ? (
            <p className="text-sm text-ink-400">
              Todavía no hay movimientos. Toca un jugador para registrar su entrada.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {timeline(view).map((entry) =>
                entry.kind === 'transaction' ? (
                  <TransactionRow
                    key={entry.transaction.id}
                    transaction={entry.transaction}
                    name={nameOf(entry.transaction.playerId)}
                    canVoid={open && authorized.includes(entry.transaction)}
                    onVoid={() => {
                      setNotice(null);
                      setPanel({ kind: 'void', transactionId: entry.transaction.id });
                    }}
                  />
                ) : (
                  <li
                    key={`left-${entry.seat.player.id}`}
                    className="rounded-2xl bg-ink-850 px-3 py-2.5 text-sm text-ivory-100"
                  >
                    {formatTime(entry.at)} · {entry.seat.player.name} se fue con{' '}
                    {groupThousands(entry.seat.seat.finalChips ?? 0)} fichas
                    <br />
                    <span className="text-ink-300">Se le paga al cierre</span>
                  </li>
                ),
              )}
            </ul>
          )}
        </Section>
      </div>
    );
  })();

  return (
    <PanelSlide key={panelKey(panel)} direction={slide.direction}>
      {content}
    </PanelSlide>
  );
}

/** Dónde va el puesto `index` de `count` alrededor del óvalo: el 1 abajo, hacia la derecha. */
export function seatPosition(index: number, count: number): { left: string; top: string } {
  const angle = Math.PI / 2 + (index * 2 * Math.PI) / Math.max(count, 1);
  const left = 50 + 41 * Math.cos(angle);
  const top = 50 + 43 * Math.sin(angle);
  return { left: `${left.toFixed(2)}%`, top: `${top.toFixed(2)}%` };
}

/** Tamaño de cada puesto según cuántos hay, para que 20 no se encimen alrededor del óvalo. */
export function seatSize(count: number): { readonly avatar: number; readonly showName: boolean } {
  if (count <= 8) return { avatar: 44, showName: true };
  if (count <= 12) return { avatar: 36, showName: true };
  return { avatar: 30, showName: false };
}

/**
 * Lo que dice debajo de la ficha. En la mesa sencilla el número no se pierde al ponerle nombre:
 * "4 · Pacho". Un "Jugador 4" sin nombre ya muestra el 4 en la ficha.
 */
export function seatLabel(name: string, seat: number, simple: boolean): string {
  if (!simple) return name;
  return name === numberedName(seat) ? String(seat) : `${String(seat)} · ${name}`;
}

/** El pozo achica la letra con montos largos para no salirse del paño. */
export function potTextClass(pot: number): string {
  const length = formatPesos(pot).length;
  if (length > 12) return 'text-2xl';
  if (length > 9) return 'text-3xl';
  return 'text-4xl';
}

/**
 * La mesa de paño: el pozo en el centro y los jugadores como fichas alrededor del riel. Los puestos
 * son un atajo para el dedo; la lista de jugadores de abajo es la versión accesible.
 */
function PokerTable({
  view,
  onSeat,
  flight,
}: {
  readonly view: SessionView;
  readonly onSeat: ((playerId: string) => void) | undefined;
  readonly flight: { readonly playerId: string; readonly id: number } | null;
}): React.JSX.Element {
  const count = view.players.length;
  const size = seatSize(count);
  const reduce = useReducedMotion() === true;
  const flightFrom =
    flight === null ? -1 : view.players.findIndex((p) => p.player.id === flight.playerId);
  return (
    <section
      aria-label="La mesa"
      className="animate-rise relative mx-auto aspect-[4/5] w-full max-w-sm [@media(max-height:560px)]:aspect-[16/9] [@media(max-height:560px)]:max-w-none"
    >
      {/* El riel negro con un filo rojo, y el paño adentro. */}
      <div className="absolute inset-[9%] rounded-[50%] bg-[radial-gradient(120%_80%_at_50%_0%,#2a2a31,#0a0a0b_70%)] p-[3.5%] shadow-[0_0_0_5px_rgb(10_10_11),0_30px_60px_-20px_rgb(0_0_0/0.9),inset_0_2px_0_rgb(255_255_255/0.08)] ring-2 ring-chip-600/80">
        <div className="felt relative flex h-full w-full flex-col items-center justify-center rounded-[50%] shadow-[inset_0_0_40px_rgb(0_0_0/0.6)]">
          <div className="pointer-events-none absolute inset-[7%] rounded-[50%] border border-dashed border-ivory-100/25" />
          <p className="text-xs font-bold tracking-wide text-felt-300">
            {view.session.simple ? 'Mesa sencilla' : SESSION_TYPE_LABEL[view.session.type]} ·{' '}
            {SESSION_STATUS_LABEL[view.session.status]}
          </p>
          <p className="mt-1 text-[0.625rem] font-extrabold tracking-[0.2em] text-felt-300/80">
            POZO
          </p>
          <Money
            as="p"
            value={view.pot}
            className={`font-display ${potTextClass(view.pot)} max-w-[85%] text-center font-extrabold break-all text-ivory-50 drop-shadow-[0_2px_8px_rgb(0_0_0/0.5)]`}
          />
          <p className="max-w-[10rem] text-center text-[0.6875rem] leading-snug text-ivory-300">
            En la mesa (autorizado). Cuota de la casa: {formatPesos(view.session.houseFee)}.
          </p>
          <p className="mt-1 text-[0.6875rem] text-ivory-300/70">
            {formatWhen(view.session.createdAt)}
          </p>
        </div>
      </div>
      <ul aria-hidden="true">
        {view.players.map((p, index) => {
          const left = p.seat.leftAt !== null;
          return (
            <li
              key={p.player.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={seatPosition(index, count)}
            >
              <button
                type="button"
                tabIndex={-1}
                disabled={onSeat === undefined}
                onClick={() => {
                  onSeat?.(p.player.id);
                }}
                className={`flex ${size.showName ? 'w-16' : 'w-9'} flex-col items-center gap-0.5 transition-transform enabled:active:scale-90`}
              >
                <motion.span
                  className="relative"
                  initial={reduce ? false : { y: -40, scale: 1.3, opacity: 0, rotate: -90 }}
                  animate={{ y: 0, scale: 1, opacity: 1, rotate: 0 }}
                  transition={{ ...spring.bouncy, delay: Math.min(index, 10) * 0.03 }}
                >
                  <ChipAvatar
                    name={p.player.name}
                    size={size.avatar}
                    blocked={p.blocked}
                    faded={left}
                  />
                  {p.blocked ? (
                    <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-chip-500 text-[0.625rem] font-black text-ivory-50 ring-2 ring-ink-950">
                      !
                    </span>
                  ) : null}
                </motion.span>
                {size.showName &&
                seatLabel(p.player.name, p.seat.seat, view.session.simple) !==
                  String(p.seat.seat) ? (
                  <span className="max-w-full truncate rounded-full bg-ink-950/80 px-1.5 text-[0.6875rem] font-bold text-ivory-100">
                    {seatLabel(p.player.name, p.seat.seat, view.session.simple)}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      {flightFrom < 0 || reduce || flight === null ? null : (
        <ChipFlight key={flight.id} from={seatPosition(flightFrom, count)} />
      )}
    </section>
  );
}

/** Cuatro fichas salen del puesto, una tras otra, y caen en el pozo. */
function ChipFlight({
  from,
}: {
  readonly from: { readonly left: string; readonly top: string };
}): React.JSX.Element {
  const colors = ['bg-chip-500', 'bg-ivory-100', 'bg-felt-500', 'bg-chip-500'] as const;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {colors.map((color, index) => (
        <motion.span
          key={index}
          className={`absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-ink-950/50 ${color} shadow-[0_4px_8px_rgb(0_0_0/0.6)]`}
          initial={{ left: from.left, top: from.top, scale: 0.6, opacity: 0 }}
          animate={{ left: '50%', top: '47%', scale: [0.6, 1.1, 0.7], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 0.6, ease: ease.inout, delay: 0.15 + index * 0.06 }}
          onAnimationComplete={() => {
            if (index === colors.length - 1) haptic('land');
          }}
        />
      ))}
    </div>
  );
}

type TimelineEntry =
  | { readonly kind: 'transaction'; readonly at: number; readonly transaction: SessionTransaction }
  | { readonly kind: 'left'; readonly at: number; readonly seat: SessionPlayerView };

/** Movimientos y salidas de la noche, lo más reciente arriba. */
export function timeline(view: SessionView): TimelineEntry[] {
  const entries: TimelineEntry[] = view.transactions.map((transaction) => ({
    kind: 'transaction',
    at: transaction.createdAt,
    transaction,
  }));
  for (const seat of view.players) {
    if (seat.seat.leftAt !== null) entries.push({ kind: 'left', at: seat.seat.leftAt, seat });
  }
  // Estable: con la misma hora, se respeta el orden de llegada.
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.at - a.entry.at || b.index - a.index)
    .map(({ entry }) => entry);
}

/**
 * El cuadre en vivo (revisión de QA, punto 20): cuánto entró por cada medio y cuántas fichas hay en
 * juego. Usa el mismo cuadre de `core` que el cierre, sin pagos todavía.
 */
function LiveCount({ view }: { readonly view: SessionView }): React.JSX.Element {
  const { lines, total } = reconcileAccounts({
    transactions: view.transactions,
    payouts: [],
    expenses: [],
    previousDebtPayments: [],
  });
  const inPlay = chipsInPlay(
    view.transactions,
    view.players.flatMap((p) => (p.seat.leftAt === null ? [] : [p.seat.finalChips ?? 0])),
  );
  return (
    <Section title="Cuadre de esta noche">
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {lines.map((line) => (
          <div key={line.method} className="rounded-2xl bg-ink-850 px-3 py-2">
            <dt className="text-ink-300">{METHOD_LABEL[line.method]}</dt>
            <dd className="font-display text-lg font-bold break-all text-ivory-50 tabular">
              {formatPesos(line.collected)}
            </dd>
          </div>
        ))}
        <div className="rounded-2xl border border-felt-500/30 bg-felt-900/40 px-3 py-2">
          <dt className="text-felt-300">Total</dt>
          <dd className="font-display text-lg font-bold break-all text-ivory-50 tabular">
            {formatPesos(total)}
          </dd>
        </div>
        <div className="rounded-2xl bg-ink-850 px-3 py-2">
          <dt className="text-ink-300">Fichas en juego</dt>
          <dd className="font-display text-lg font-bold break-all text-ivory-50 tabular">
            {groupThousands(inPlay)}
          </dd>
        </div>
      </dl>
    </Section>
  );
}

function SeatBadge({ seat }: { readonly seat: SessionPlayerView }): React.JSX.Element | null {
  if (seat.blocked) return <Badge tone="blocked">BLOQUEADO</Badge>;
  if (seat.seat.leftAt !== null) {
    return <Badge tone="muted">Se fue · {groupThousands(seat.seat.finalChips ?? 0)} fichas</Badge>;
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
    <li className="flex items-center justify-between gap-2 rounded-2xl bg-ink-850 px-3 py-2.5 text-sm">
      <span>
        {/* Lo que no cuenta va tachado; el motivo no, para que se lea. */}
        <span className={struck ? 'text-ink-400 line-through' : 'text-ivory-100'}>
          {formatTime(transaction.createdAt)} · {name} · {KIND_LABEL[transaction.kind]}{' '}
          {formatPesos(transaction.amount)} · {METHOD_LABEL[transaction.method]}
        </span>
        <br />
        <span
          className={
            status === 'authorized'
              ? 'font-semibold text-felt-300'
              : struck
                ? 'text-ink-400'
                : 'font-semibold text-chip-300'
          }
        >
          {transactionStep(transaction)}
          {transaction.reason === null ? '' : `: ${transaction.reason}`}
        </span>
      </span>
      {canVoid ? (
        <button
          type="button"
          onClick={onVoid}
          className="min-h-11 shrink-0 rounded-xl border border-chip-500/60 px-3 font-bold text-chip-300 active:bg-chip-900/50"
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
  onRename,
  accounts,
  onBuy,
  onContinue,
  onLeave,
  onUndoLeave,
  onBack,
}: {
  readonly view: SessionView;
  readonly seat: SessionPlayerView;
  /** Mesa sencilla: ponerle nombre al número. Devuelve el error o null. */
  readonly onRename: (name: string, phone: string | null) => Promise<string | null>;
  readonly accounts: BankAccounts | null;
  /** Compra con ese medio. Devuelve el error o null. */
  readonly onBuy: (purchase: TransactionKind, method: PaymentMethod) => Promise<string | null>;
  readonly onContinue: (transactionId: string) => void;
  readonly onLeave: () => void;
  readonly onUndoLeave: () => void;
  readonly onBack: () => void;
}): React.JSX.Element {
  const name = seat.player.name;
  const pending = view.transactions.find((t) => t.playerId === seat.player.id && isUnresolved(t));
  const purchase = nextPurchase(view, seat.player.id);
  const left = seat.seat.leftAt !== null;

  return (
    <div className="flex flex-col gap-4">
      <BackButton label="La mesa" onBack={onBack} />
      <Section title={name}>
        <div className="mb-4 flex items-center gap-3">
          <ChipAvatar name={name} size={56} blocked={pending !== undefined} faded={left} />
          <Money
            value={seat.paidIn}
            className="font-display text-3xl font-extrabold text-ivory-50"
          />
        </div>
        <p className="mb-4 text-sm text-ink-300">
          Puesto {seat.seat.seat}. Ha puesto {formatPesos(seat.paidIn)} (
          {groupThousands(seat.chipsBought)} fichas).
        </p>
        <div className="flex flex-col gap-3">
          {left ? (
            <>
              <p className="text-sm text-ink-300">
                Se fue con {groupThousands(seat.seat.finalChips ?? 0)} fichas. Se le paga al cierre.
              </p>
              {view.session.status === 'open' ? (
                <Button variant="secondary" onClick={onUndoLeave}>
                  Corregir la salida
                </Button>
              ) : null}
            </>
          ) : pending !== undefined ? (
            <>
              <p className="text-sm font-semibold text-chip-300">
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
                <p className="text-sm text-ink-400">Esta mesa no permite recargas.</p>
              ) : (
                <MethodPicker
                  title={`${KIND_LABEL[purchase]} de ${formatPesos(
                    (purchase === 'buy_in'
                      ? view.session.buyIn
                      : (view.session.rebuy ?? view.session.buyIn)
                    ).amount,
                  )}`}
                  accounts={accounts}
                  onPick={(method) => onBuy(purchase, method)}
                />
              )}
              <Button variant="secondary" icon="exit" onClick={onLeave}>
                Se va de la mesa
              </Button>
            </>
          )}
        </div>
      </Section>
      {view.session.simple && view.session.status === 'open' ? (
        <RenameForm key={name} name={name} phone={seat.player.phone} onRename={onRename} />
      ) : null}
    </div>
  );
}

/** En la mesa sencilla, al número se le puede poner nombre durante la noche. */
function RenameForm({
  name,
  phone,
  onRename,
}: {
  readonly name: string;
  readonly phone: string | null;
  readonly onRename: (name: string, phone: string | null) => Promise<string | null>;
}): React.JSX.Element {
  const [value, setValue] = useState(name);
  const [phoneValue, setPhoneValue] = useState(phone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const contacts = useContacts();
  const unchanged = value.trim() === name && phoneValue === phone;
  return (
    <Section title="Ponerle nombre">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim().length === 0) {
            setError('Escribe el nombre.');
            return;
          }
          void runBusy(setBusy, setError, () => onRename(value.trim(), phoneValue));
        }}
      >
        {contacts === null ? null : (
          <Button
            variant="secondary"
            icon="phone"
            onClick={() => {
              setError(null);
              contacts.pick().then(
                (contact) => {
                  if (contact === null) return;
                  setValue(contact.name);
                  setPhoneValue(contact.phone);
                },
                (failure: unknown) => {
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : 'No se pudo abrir los contactos del celular.',
                  );
                },
              );
            }}
          >
            Buscar en mis contactos
          </Button>
        )}
        <TextField
          label="Nombre o apodo"
          value={value}
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
          hint="Solo para esta noche: no entra a la lista de Jugadores."
        />
        <ErrorText message={error} />
        <Button type="submit" variant="secondary" disabled={busy || unchanged}>
          Guardar el nombre
        </Button>
      </form>
    </Section>
  );
}

const METHOD_ICON: Record<PaymentMethod, IconName> = {
  cash: 'cash',
  nequi: 'phone',
  daviplata: 'phone',
  bank: 'bank',
};

/** El número de la cuenta de ese medio, para dictárselo al jugador (docs/01). */
export function accountFor(method: PaymentMethod, accounts: BankAccounts | null): string | null {
  if (accounts === null || method === 'cash') return null;
  return accounts[method];
}

/** "¿Cómo pagó?": un toque por medio, con el número de la cuenta a la vista. */
function MethodPicker({
  title,
  accounts,
  onPick,
}: {
  readonly title: string;
  readonly accounts: BankAccounts | null;
  readonly onPick: (method: PaymentMethod) => Promise<string | null>;
}): React.JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-3">
      <p className="font-display text-lg font-bold text-ivory-50">{title}</p>
      <p className="text-sm text-ink-300">¿Cómo pagó?</p>
      <div className="grid grid-cols-2 gap-3">
        {METHODS.map((method) => {
          const account = accountFor(method, accounts);
          return (
            <button
              key={method}
              type="button"
              disabled={busy}
              onClick={() => {
                if (tapsHeld()) return;
                void runBusy(setBusy, setError, () => onPick(method));
              }}
              className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border border-white/[0.08] bg-gradient-to-b from-ink-800 to-ink-900 px-2 text-lg font-bold text-ivory-50 transition-transform active:scale-95 active:border-felt-500/60 disabled:opacity-50"
            >
              <Icon name={METHOD_ICON[method]} size={26} className="text-felt-300" />
              {METHOD_LABEL[method]}
              {account === null ? null : (
                <span className="max-w-full text-sm font-semibold break-all text-ivory-300 tabular">
                  {account}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <ErrorText message={error} />
    </div>
  );
}

/** "Equivalen a $120.000.", con el valor de la ficha de la entrada; vacío si no da pesos enteros. */
export function chipsWorth(chips: number, buyIn: Purchase): string {
  const pesos = chips * buyIn.amount;
  return pesos % buyIn.chips === 0 ? `Equivalen a ${formatPesos(pesos / buyIn.chips)}.` : '';
}

function LeaveForm({
  name,
  max,
  buyIn,
  onConfirm,
  onCancel,
}: {
  readonly name: string;
  /** Fichas en juego: nadie se va con más (docs/03). */
  readonly max: number;
  readonly buyIn: Purchase;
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
          if (chips > max) {
            setError(`No hay tantas fichas en juego: como mucho ${groupThousands(max)}.`);
            return;
          }
          void onConfirm(chips).then(setError);
        }}
      >
        <p className="text-sm text-ink-300">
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
        <p className="text-sm text-ink-400">
          En juego hay {groupThousands(max)} fichas.
          {chips === null || chips > max ? null : ` ${chipsWorth(chips, buyIn)}`}
        </p>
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
      <p className="mb-3 text-sm text-ink-300">Llega tarde: se sienta al final del orden.</p>
      {players === null ? null : players.length === 0 ? (
        <p className="text-sm font-semibold text-chip-300">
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

/** Qué tan adentro está un panel: la mesa, luego el jugador o el reloj, luego sus formularios. */
function panelDepth(panel: Panel): number {
  switch (panel.kind) {
    case 'table':
      return 0;
    case 'player':
    case 'clock':
    case 'add-player':
      return 1;
    case 'flow':
    case 'leave':
    case 'undo-leave':
    case 'void':
      return 2;
  }
}

function panelKey(panel: Panel): string {
  return Object.values(panel).join(':');
}

/**
 * El panel nuevo entra corto (48 px) desde el lado al que se va: rápido y sin tirones en el WebView. El
 * anterior se va de una, sin animación de salida, para no tener dos pantallas a la vez.
 */
function PanelSlide({
  direction,
  children,
}: {
  readonly direction: 1 | -1;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <motion.div
      initial={{ x: direction * 48, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={spring.panel}
    >
      {children}
    </motion.div>
  );
}
