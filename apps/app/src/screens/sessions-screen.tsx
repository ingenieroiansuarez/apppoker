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
          icon="plus"
          onClick={() => {
            setView({ kind: 'new' });
          }}
        >
          Nueva mesa libre
        </Button>
      </div>
      <Section title="Esta noche">
        {current.length === 0 ? (
          <p className="text-sm text-ink-400">No hay mesas abiertas.</p>
        ) : (
          <SessionRows
            sessions={current}
            onOpen={(sessionId) => {
              setView({ kind: 'session', sessionId });
            }}
          />
        )}
      </Section>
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
      {sessions.map(({ session, playerCount, pot }) => (
        <li key={session.id}>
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
