import { listSessions, type SessionSummary } from '@poker/application';
import { formatPesos } from '@poker/core';
import { useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import { formatWhen, SESSION_STATUS_LABEL, SESSION_TYPE_LABEL } from '../labels';
import { Button, Section } from '../ui';
import { NewCashGameScreen } from './new-cash-game-screen';
import { SessionScreen } from './session-screen';

type View =
  | { readonly kind: 'list' }
  | { readonly kind: 'new' }
  | { readonly kind: 'session'; readonly sessionId: string };

/** Las mesas: las abiertas arriba, para volver rápido a la de esta noche. */
export function SessionsScreen(): React.JSX.Element {
  const deps = useDeps();
  const [view, setView] = useState<View>({ kind: 'list' });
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
      <p role="status" className="text-emerald-300">
        Cargando…
      </p>
    );
  }

  const current = sessions.filter((s) => s.session.status !== 'closed');
  const past = sessions.filter((s) => s.session.status === 'closed');

  return (
    <div className="flex flex-col gap-4">
      <Button
        onClick={() => {
          setView({ kind: 'new' });
        }}
      >
        Nueva mesa libre
      </Button>
      <Section title="Esta noche">
        {current.length === 0 ? (
          <p className="text-sm text-emerald-300">No hay mesas abiertas.</p>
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
    <ul className="flex flex-col divide-y divide-emerald-800">
      {sessions.map(({ session, playerCount, pot }) => (
        <li key={session.id}>
          <button
            type="button"
            onClick={() => {
              onOpen(session.id);
            }}
            className="flex min-h-14 w-full items-center justify-between gap-2 py-2 text-left"
          >
            <span>
              <span className="font-medium">{SESSION_TYPE_LABEL[session.type]}</span>
              <br />
              <span className="text-sm text-emerald-400">
                {formatWhen(session.createdAt)} · {playerCount} jugadores
              </span>
            </span>
            <span className="text-right">
              {formatPesos(pot)}
              <br />
              <span className="text-sm text-emerald-400">
                {SESSION_STATUS_LABEL[session.status]}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
