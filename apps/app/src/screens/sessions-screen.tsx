import { listSessions, type SessionSummary } from '@poker/application';
import { useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import { BACK_LEVEL, useBackHandler } from '../back-button';
import { useScreenChange } from '../screen-change';
import { formatWhen, SESSION_STATUS_LABEL, SESSION_TYPE_LABEL } from '../labels';
import { ChipMark, Icon } from '../brand';
import { Button, Money, Section } from '../ui';
import { NewCashGameScreen } from './new-cash-game-screen';
import { SessionScreen } from './session-screen';

type View =
  | { readonly kind: 'list' }
  | { readonly kind: 'new' }
  | { readonly kind: 'session'; readonly sessionId: string };

/**
 * La mesa que estaba a la vista. Al cambiar de pestaña y volver, se abre otra vez ahí y no en la lista
 * (revisión de QA, punto 25). Vive mientras la app esté abierta.
 */
let lastSessionId: string | null = null;

/** Para las pruebas: olvidar la última mesa. */
export function forgetLastSession(): void {
  lastSessionId = null;
}

/** Las mesas: las abiertas arriba, para volver rápido a la de esta noche. */
export function SessionsScreen(): React.JSX.Element {
  const deps = useDeps();
  const [view, setView] = useState<View>(() =>
    lastSessionId === null ? { kind: 'list' } : { kind: 'session', sessionId: lastSessionId },
  );
  useEffect(() => {
    lastSessionId = view.kind === 'session' ? view.sessionId : null;
  }, [view]);
  useScreenChange(view);
  useBackHandler(
    BACK_LEVEL.tab,
    view.kind === 'list'
      ? null
      : () => {
          setView({ kind: 'list' });
        },
  );
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);

  useEffect(() => {
    if (view.kind !== 'list') return undefined;
    let active = true;
    void listSessions(deps).then((list) => {
      if (active) setSessions(list);
    });
    return () => {
      active = false;
    };
  }, [deps, view]);

  const toList = (): void => {
    setView({ kind: 'list' });
  };

  if (view.kind === 'new') {
    return (
      <NewCashGameScreen
        onCreated={(sessionId) => {
          setView({ kind: 'session', sessionId });
        }}
        onCancel={toList}
      />
    );
  }
  if (view.kind === 'session') {
    return <SessionScreen sessionId={view.sessionId} onBack={toList} />;
  }
  if (sessions === null) {
    return (
      <p role="status" className="text-ink-300">
        Cargando…
      </p>
    );
  }

  const current = sessions.filter((s) => s.session.status !== 'closed');
  const past = sessions.filter((s) => s.session.status === 'closed');

  return (
    <div className="flex flex-col gap-4">
      {current.length === 0 ? (
        // Sin mesas: el paño vacío espera la primera ficha (pulido 17-dic-2026).
        <div className="animate-rise surface flex flex-col items-center gap-3 px-5 pt-7 pb-5 text-center">
          <div className="felt relative grid h-32 w-48 place-items-center rounded-[50%] shadow-[0_0_0_5px_rgb(10_10_11),0_0_0_7px_rgb(184_19_34/0.7),inset_0_0_30px_rgb(0_0_0/0.6)]">
            <div className="pointer-events-none absolute inset-[9%] rounded-[50%] border border-dashed border-ivory-100/25" />
            <ChipMark size={64} className="splash-chip drop-shadow-[0_12px_16px_rgb(0_0_0/0.6)]" />
          </div>
          <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ivory-50">
            Esta noche
          </h2>
          <p className="text-sm text-ink-300">No hay mesas abiertas.</p>
          <p className="max-w-[16rem] text-sm text-ivory-300">
            Abre una para anotar entradas y recargas. La plata de la noche, clara y sin discusiones.
          </p>
          <div className="mt-2 w-full">
            <Button
              variant="brand"
              size="lg"
              icon="plus"
              onClick={() => {
                setView({ kind: 'new' });
              }}
            >
              Nueva mesa libre
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="felt animate-rise relative overflow-hidden rounded-[2rem] border border-felt-500/25 p-5">
            <ChipMark
              size={120}
              className="pointer-events-none absolute -top-6 -right-8 rotate-12 opacity-90 drop-shadow-[0_18px_24px_rgb(0_0_0/0.6)]"
            />
            <p className="text-xs font-bold tracking-wide text-felt-300">Mesas abiertas</p>
            <p className="font-display text-5xl font-extrabold text-ivory-50 tabular">
              {current.length}
            </p>
            <p className="mt-1 mb-4 max-w-[13rem] text-sm text-ivory-300">
              La plata de la noche, clara y sin discusiones.
            </p>
            <Button
              variant="brand"
              size="lg"
              icon="plus"
              onClick={() => {
                setView({ kind: 'new' });
              }}
            >
              Nueva mesa libre
            </Button>
          </div>
          <Section title="Esta noche">
            <SessionRows
              sessions={current}
              onOpen={(sessionId) => {
                setView({ kind: 'session', sessionId });
              }}
            />
          </Section>
        </>
      )}
      {past.length === 0 ? null : (
        <Section title="Anteriores">
          <SessionRows
            sessions={past}
            onOpen={(sessionId) => {
              setView({ kind: 'session', sessionId });
            }}
          />
        </Section>
      )}
    </div>
  );
}

function SessionRows({
  sessions,
  onOpen,
}: {
  readonly sessions: readonly SessionSummary[];
  readonly onOpen: (sessionId: string) => void;
}): React.JSX.Element {
  return (
    <ul className="flex flex-col gap-2">
      {sessions.map(({ session, playerCount, pot }, index) => (
        <li
          key={session.id}
          className="animate-rise"
          style={{ animationDelay: `${String(Math.min(index, 8) * 35)}ms` }}
        >
          <button
            type="button"
            onClick={() => {
              onOpen(session.id);
            }}
            className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-ink-850 px-3 py-2.5 text-left transition-transform active:scale-[0.98]"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-felt-800 text-felt-300">
              <Icon name="table" size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-bold text-ivory-50">
                {session.simple ? 'Mesa sencilla' : SESSION_TYPE_LABEL[session.type]}
              </span>
              <br />
              <span className="text-sm text-ink-400">
                {formatWhen(session.createdAt)} · {playerCount} jugadores
              </span>
            </span>
            <span className="text-right">
              <Money value={pot} className="font-display font-bold text-ivory-50" />
              <br />
              <span
                className={`text-xs font-bold ${session.status === 'closed' ? 'text-ink-400' : 'text-felt-300'}`}
              >
                {SESSION_STATUS_LABEL[session.status]}
              </span>
            </span>
            <Icon name="chevron" size={18} className="text-ink-400" />
          </button>
        </li>
      ))}
    </ul>
  );
}
