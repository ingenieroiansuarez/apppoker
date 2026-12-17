import {
  configureClock,
  getClock,
  runClock,
  type ClockAction,
  type SessionClock,
} from '@poker/application';
import {
  generateBlindStructure,
  MAX_GENERATED_LEVELS,
  viewClock,
  type BlindLevel,
  type ClockView,
} from '@poker/core';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { BACK_LEVEL, useBackHandler } from '../back-button';
import {
  blindsText,
  clockNotices,
  levelName,
  useBlindAlarms,
  type BlindAlarms,
} from '../blind-alarms';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import {
  BackButton,
  Badge,
  Button,
  ErrorText,
  groupThousands,
  NumberField,
  runBusy,
  Section,
} from '../ui';

/**
 * El reloj de ciegas de una mesa (H4, DT-018): se configura con una propuesta automática que se puede
 * editar nivel por nivel, y en la mesa se ve grande. El nivel se deriva de la hora (docs/03), así que
 * las ciegas suben solas aunque nadie toque el celular.
 */

const MINUTE = 60_000;
/** Si la hora del celular salta más que esto frente al reloj interno, se avisa (docs/03). */
const CLOCK_JUMP_MS = 5_000;

/** "12:05", o "1:02:05" si pasa de una hora. Redondea hacia arriba: 0:00 es que ya se acabó. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes)}:${seconds}`;
}

export interface ClockDraft {
  readonly startingSmallBlind: number | null;
  readonly minutesPerLevel: number | null;
  readonly levels: number | null;
  readonly breakEvery: number | null;
  readonly breakMinutes: number | null;
  readonly warningMinutes: number | null;
}

/**
 * La propuesta de entrada (docs/06 #8: 15 minutos por nivel, descanso cada 6 niveles). La ciega grande
 * inicial es la centésima parte de las fichas de la entrada: cada uno arranca con 100 ciegas grandes.
 */
export function defaultDraft(buyInChips: number): ClockDraft {
  return {
    startingSmallBlind: Math.max(1, Math.round(buyInChips / 200)),
    minutesPerLevel: 15,
    levels: 12,
    breakEvery: 6,
    breakMinutes: 10,
    warningMinutes: 1,
  };
}

/** La estructura que propone el borrador, o null si le falta algo. */
export function proposeLevels(draft: ClockDraft): BlindLevel[] | null {
  const { startingSmallBlind, minutesPerLevel, levels, breakEvery, breakMinutes } = draft;
  if (
    startingSmallBlind === null ||
    minutesPerLevel === null ||
    levels === null ||
    breakEvery === null
  ) {
    return null;
  }
  try {
    return generateBlindStructure({
      startingSmallBlind,
      minutesPerLevel,
      levels,
      breakEvery,
      breakMinutes: breakMinutes ?? 0,
    });
  } catch {
    return null;
  }
}

/** Los minutos de cada nivel, para mostrar "15 min". */
const minutes = (level: BlindLevel): string => `${String(level.minutes)} min`;

/** La hora del celular, cada medio segundo mientras `active`. */
function useNow(active: boolean): number {
  const deps = useDeps();
  const [now, setNow] = useState(() => deps.clock.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => {
      setNow(deps.clock.now());
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, deps]);
  return now;
}

/**
 * Aviso si alguien cambia la hora del celular: el reloj del sistema y el monotónico (`performance.now`)
 * deben avanzar igual (docs/03).
 */
function useClockJump(active: boolean): boolean {
  const [jumped, setJumped] = useState(false);
  const last = useRef<{ wall: number; mono: number } | null>(null);
  useEffect(() => {
    if (!active) return undefined;
    last.current = { wall: Date.now(), mono: performance.now() };
    const timer = window.setInterval(() => {
      const wall = Date.now();
      const mono = performance.now();
      const before = last.current;
      if (before !== null && Math.abs(wall - before.wall - (mono - before.mono)) > CLOCK_JUMP_MS) {
        setJumped(true);
      }
      last.current = { wall, mono };
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [active]);
  return jumped;
}

/** Cómo quedaron las alarmas después del último cambio. */
type AlarmState =
  | { readonly kind: 'none' }
  | { readonly kind: 'web' }
  | { readonly kind: 'set'; readonly exact: boolean; readonly count: number }
  | { readonly kind: 'failed'; readonly message: string };

async function syncAlarms(
  alarms: BlindAlarms | null,
  clock: SessionClock,
  now: number,
): Promise<AlarmState> {
  const notices = clockNotices(clock, now);
  if (alarms === null) return notices.length === 0 ? { kind: 'none' } : { kind: 'web' };
  try {
    const { exact } = await alarms.replace(notices);
    return notices.length === 0 ? { kind: 'none' } : { kind: 'set', exact, count: notices.length };
  } catch (error) {
    return { kind: 'failed', message: error instanceof Error ? error.message : String(error) };
  }
}

/** El reloj en pequeño, arriba de la mesa. Toca para abrirlo. */
export function ClockSummary({
  sessionId,
  open,
  onOpen,
}: {
  readonly sessionId: string;
  readonly open: boolean;
  readonly onOpen: () => void;
}): React.JSX.Element | null {
  const deps = useDeps();
  const [clock, setClock] = useState<SessionClock | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void getClock(deps, sessionId).then((found) => {
      if (active) setClock(found);
    });
    return () => {
      active = false;
    };
  }, [deps, sessionId]);
  const now = useNow(clock?.status === 'running');

  if (clock === undefined) return null;
  if (clock === null) {
    return open ? (
      <Button variant="secondary" icon="pulse" onClick={onOpen}>
        Poner el reloj de ciegas
      </Button>
    ) : null;
  }
  const view = viewClock(clock, now);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Reloj de ciegas: ${levelName(clock.levels, view.levelIndex)}, ${blindsText(view.level)}, quedan ${formatRemaining(view.remainingMs)}`}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-felt-500/40 bg-gradient-to-r from-felt-900/80 to-ink-850 px-4 py-2 text-left transition-transform active:scale-[0.98]"
    >
      <span className="min-w-0 flex-1">
        <span className="text-xs font-bold tracking-wide text-felt-300">
          {levelName(clock.levels, view.levelIndex)} · {statusText(view)}
        </span>
        <br />
        <span className="font-display text-xl font-bold text-ivory-50 tabular">
          {blindsText(view.level)}
        </span>
      </span>
      <span className="font-display text-3xl font-bold text-ivory-50 tabular">
        {formatRemaining(view.remainingMs)}
      </span>
    </button>
  );
}

function statusText(view: ClockView): string {
  if (view.finished) return 'Terminó';
  if (view.status === 'idle') return 'Sin arrancar';
  if (view.status === 'paused') return 'En pausa';
  return 'Corriendo';
}

/** La pantalla del reloj: lo configura si no hay, o lo muestra grande con sus botones. */
export function ClockScreen({
  sessionId,
  buyInChips,
  onBack,
}: {
  readonly sessionId: string;
  readonly buyInChips: number;
  readonly onBack: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const alarms = useBlindAlarms();
  const [clock, setClock] = useState<SessionClock | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [alarmState, setAlarmState] = useState<AlarmState>({ kind: 'none' });

  useEffect(() => {
    let active = true;
    void getClock(deps, sessionId).then((found) => {
      if (!active) return;
      setClock(found);
      if (found === null) setEditing(true);
    });
    return () => {
      active = false;
    };
  }, [deps, sessionId]);

  // Con el reloj ya puesto, Atrás desde "Cambiar las ciegas" vuelve al reloj, no a la mesa.
  useBackHandler(
    BACK_LEVEL.flow,
    editing && clock !== null && clock !== undefined
      ? () => {
          setEditing(false);
        }
      : null,
  );

  const changed = useCallback(
    async (next: SessionClock) => {
      setClock(next);
      setAlarmState(await syncAlarms(alarms, next, deps.clock.now()));
    },
    [alarms, deps],
  );

  if (clock === undefined) {
    return (
      <p role="status" className="text-ink-300">
        Cargando el reloj…
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BackButton label="Mesa" onBack={onBack} />
      <h1 className="font-display text-2xl font-bold text-ivory-50" tabIndex={-1}>
        Reloj de ciegas
      </h1>
      {editing || clock === null ? (
        <ClockSetup
          sessionId={sessionId}
          current={clock}
          buyInChips={buyInChips}
          onSaved={async (saved) => {
            await changed(saved);
            setEditing(false);
          }}
          onCancel={
            clock === null
              ? undefined
              : () => {
                  setEditing(false);
                }
          }
        />
      ) : (
        <LiveClock
          clock={clock}
          alarmState={alarmState}
          onAction={async (action) => {
            const result = await runClock(deps, { sessionId, action });
            if (!result.ok) return messageFor(result.error);
            await changed(result.value);
            return null;
          }}
          onAllowExact={
            alarms === null
              ? undefined
              : async () => {
                  if (await alarms.allowExact()) await changed(clock);
                }
          }
          onEdit={() => {
            setEditing(true);
          }}
        />
      )}
    </div>
  );
}

function LiveClock({
  clock,
  alarmState,
  onAction,
  onAllowExact,
  onEdit,
}: {
  readonly clock: SessionClock;
  readonly alarmState: AlarmState;
  readonly onAction: (action: ClockAction) => Promise<string | null>;
  readonly onAllowExact: (() => Promise<void>) | undefined;
  readonly onEdit: () => void;
}): React.JSX.Element {
  const now = useNow(clock.status === 'running');
  const jumped = useClockJump(clock.status === 'running');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = viewClock(clock, now);
  const started = clock.status !== 'idle';

  const act = (action: ClockAction): void => {
    void runBusy(setBusy, setError, () => onAction(action));
  };

  const main: { label: string; action: ClockAction } | null =
    clock.status === 'idle'
      ? { label: 'Arrancar el reloj', action: { kind: 'start' } }
      : clock.status === 'running'
        ? view.finished
          ? null
          : { label: 'Pausar', action: { kind: 'pause' } }
        : { label: 'Seguir', action: { kind: 'resume' } };

  return (
    <>
      <section
        aria-label="Nivel actual"
        className={`surface flex flex-col items-center gap-1 p-5 text-center ${view.level.isBreak ? 'border-felt-500/50' : ''}`}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold tracking-wide text-ivory-300">
            {levelName(clock.levels, view.levelIndex)}
          </span>
          {clock.status === 'running' && !view.finished ? null : (
            <Badge tone={view.finished ? 'blocked' : 'muted'}>
              {statusText(view).toUpperCase()}
            </Badge>
          )}
        </div>
        <p className="font-display text-4xl font-bold text-ivory-50 tabular">
          {blindsText(view.level)}
        </p>
        <p
          role="timer"
          aria-label={`Quedan ${formatRemaining(view.remainingMs)}`}
          className={`font-display text-[5.5rem] leading-none font-bold tabular ${
            view.remainingMs <= 60_000 && started ? 'text-chip-400' : 'text-ivory-50'
          }`}
        >
          {formatRemaining(view.remainingMs)}
        </p>
        <p className="text-sm text-ink-300">
          {view.nextLevel === null
            ? 'Es el último nivel.'
            : `Después: ${view.nextLevel.isBreak ? `descanso de ${minutes(view.nextLevel)}` : blindsText(view.nextLevel)}`}
        </p>
      </section>

      {main === null ? null : (
        <Button
          variant={clock.status === 'running' ? 'secondary' : 'brand'}
          disabled={busy}
          onClick={() => {
            act(main.action);
          }}
        >
          {main.label}
        </Button>
      )}
      {started ? (
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              act({ kind: 'previous' });
            }}
          >
            ← Nivel anterior
          </Button>
          <Button
            variant="secondary"
            disabled={busy || view.finished}
            onClick={() => {
              act({ kind: 'skip' });
            }}
          >
            Siguiente nivel →
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              act({ kind: 'adjust', deltaMs: -MINUTE });
            }}
          >
            −1 minuto
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              act({ kind: 'adjust', deltaMs: MINUTE });
            }}
          >
            +1 minuto
          </Button>
        </div>
      ) : null}
      <ErrorText message={error} />
      {jumped ? (
        <p role="alert" className="text-sm font-semibold text-chip-300">
          ⚠️ La hora del celular cambió. El reloj usa esa hora: revisa que el tiempo que queda esté
          bien.
        </p>
      ) : null}
      <AlarmLine state={alarmState} onAllowExact={onAllowExact} />

      <Section title="Niveles">
        <ol className="flex flex-col gap-1">
          {clock.levels.map((level, index) => (
            <li
              key={index}
              aria-current={index === view.levelIndex ? 'step' : undefined}
              className={`flex justify-between rounded-xl px-3 py-2 text-sm ${
                index === view.levelIndex
                  ? 'bg-felt-800 font-bold text-ivory-50'
                  : index < view.levelIndex
                    ? 'text-ink-400'
                    : 'text-ivory-200'
              }`}
            >
              <span>
                {levelName(clock.levels, index)} · {blindsText(level)}
              </span>
              <span className="tabular">{minutes(level)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-ink-400">
          {clock.warningSeconds === 0
            ? 'Sin aviso antes de cada cambio.'
            : `Aviso ${String(clock.warningSeconds / 60)} min antes de cada cambio.`}
        </p>
        <div className="pt-3">
          <Button variant="ghost" onClick={onEdit}>
            Cambiar las ciegas
          </Button>
        </div>
      </Section>
    </>
  );
}

function AlarmLine({
  state,
  onAllowExact,
}: {
  readonly state: AlarmState;
  readonly onAllowExact: (() => Promise<void>) | undefined;
}): React.JSX.Element | null {
  switch (state.kind) {
    case 'none':
      return null;
    case 'web':
      return (
        <p className="text-sm text-ink-300">
          En el navegador no suenan alarmas: en el celular sí, aun con la pantalla apagada.
        </p>
      );
    case 'failed':
      return (
        <p role="alert" className="text-sm font-semibold text-chip-300">
          No se pudieron programar las alarmas: {state.message}
        </p>
      );
    case 'set':
      return state.exact ? (
        <p className="text-sm text-felt-300">
          🔔 {state.count} alarmas listas: suenan aunque apagues la pantalla.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-chip-300">
            ⚠️ Android no deja poner alarmas exactas: pueden sonar tarde.
          </p>
          {onAllowExact === undefined ? null : (
            <Button
              variant="secondary"
              onClick={() => {
                void onAllowExact();
              }}
            >
              Permitir alarmas a tiempo
            </Button>
          )}
        </div>
      );
  }
}

function ClockSetup({
  sessionId,
  current,
  buyInChips,
  onSaved,
  onCancel,
}: {
  readonly sessionId: string;
  readonly current: SessionClock | null;
  readonly buyInChips: number;
  readonly onSaved: (clock: SessionClock) => Promise<void>;
  readonly onCancel: (() => void) | undefined;
}): React.JSX.Element {
  const deps = useDeps();
  const [draft, setDraft] = useState<ClockDraft>(() => {
    const base = defaultDraft(buyInChips);
    return current === null ? base : { ...base, warningMinutes: current.warningSeconds / 60 };
  });
  const [levels, setLevels] = useState<BlindLevel[]>(
    () => (current === null ? proposeLevels(draft) : [...current.levels]) ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (change: Partial<ClockDraft>): void => {
    const next = { ...draft, ...change };
    setDraft(next);
    const proposed = proposeLevels(next);
    if (proposed !== null) setLevels(proposed);
  };
  const setLevel = (index: number, change: Partial<BlindLevel>): void => {
    setLevels(levels.map((level, i) => (i === index ? { ...level, ...change } : level)));
  };
  const last = levels.filter((level) => !level.isBreak).at(-1);

  return (
    <>
      {current !== null && current.status !== 'idle' ? (
        <p className="rounded-2xl bg-chip-900/60 px-4 py-3 text-sm text-chip-200">
          Al guardar, el reloj vuelve a empezar desde el primer nivel.
        </p>
      ) : null}
      <Section title="Propuesta">
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Ciega pequeña inicial"
            prefix=""
            value={draft.startingSmallBlind}
            onChange={(value) => {
              update({ startingSmallBlind: value });
            }}
          />
          <NumberField
            label="Minutos por nivel"
            prefix=""
            value={draft.minutesPerLevel}
            onChange={(value) => {
              update({ minutesPerLevel: value });
            }}
          />
          <NumberField
            label="Niveles"
            prefix=""
            value={draft.levels}
            hint={`Hasta ${String(MAX_GENERATED_LEVELS)}.`}
            onChange={(value) => {
              update({ levels: value });
            }}
          />
          <NumberField
            label="Descanso cada"
            prefix=""
            value={draft.breakEvery}
            hint="Niveles. 0 = sin descansos."
            onChange={(value) => {
              update({ breakEvery: value });
            }}
          />
          {draft.breakEvery === 0 ? null : (
            <NumberField
              label="Minutos de descanso"
              prefix=""
              value={draft.breakMinutes}
              onChange={(value) => {
                update({ breakMinutes: value });
              }}
            />
          )}
          <NumberField
            label="Aviso antes (minutos)"
            prefix=""
            value={draft.warningMinutes}
            hint="0 = sin aviso."
            onChange={(value) => {
              setDraft({ ...draft, warningMinutes: value });
            }}
          />
        </div>
      </Section>

      <Section title={`Niveles (${String(levels.length)})`}>
        <p className="mb-3 text-xs text-ink-400">
          Puedes cambiar cualquier nivel. Pequeña / grande / ante / minutos.
        </p>
        <ol className="flex flex-col gap-2">
          {levels.map((level, index) => (
            <LevelRow
              key={index}
              name={levelName(levels, index)}
              level={level}
              onChange={(change) => {
                setLevel(index, change);
              }}
              onRemove={
                levels.length > 1
                  ? () => {
                      setLevels(levels.filter((_, i) => i !== index));
                    }
                  : undefined
              }
            />
          ))}
        </ol>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => {
              const small = last === undefined ? 100 : last.smallBlind * 2;
              setLevels([
                ...levels,
                {
                  smallBlind: small,
                  bigBlind: small * 2,
                  ante: 0,
                  minutes: last?.minutes ?? draft.minutesPerLevel ?? 15,
                  isBreak: false,
                },
              ]);
            }}
          >
            Nivel
          </Button>
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => {
              setLevels([
                ...levels,
                {
                  smallBlind: 0,
                  bigBlind: 0,
                  ante: 0,
                  minutes: draft.breakMinutes ?? 10,
                  isBreak: true,
                },
              ]);
            }}
          >
            Descanso
          </Button>
        </div>
      </Section>

      <ErrorText message={error} />
      <Button
        variant="brand"
        disabled={busy}
        onClick={() => {
          void runBusy(setBusy, setError, async () => {
            const warning = draft.warningMinutes;
            if (warning === null) return 'Escribe los minutos del aviso (0 = sin aviso).';
            const result = await configureClock(deps, {
              sessionId,
              levels,
              warningSeconds: warning * 60,
            });
            if (!result.ok) return messageFor(result.error);
            await onSaved(result.value);
            return null;
          });
        }}
      >
        Guardar el reloj
      </Button>
      {onCancel === undefined ? null : (
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      )}
    </>
  );
}

function LevelRow({
  name,
  level,
  onChange,
  onRemove,
}: {
  readonly name: string;
  readonly level: BlindLevel;
  readonly onChange: (change: Partial<BlindLevel>) => void;
  readonly onRemove: (() => void) | undefined;
}): React.JSX.Element {
  const remove =
    onRemove === undefined ? null : (
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Quitar ${name}`}
        className="min-h-11 min-w-11 rounded-xl text-ink-400 active:bg-ink-800"
      >
        ✕
      </button>
    );
  if (level.isBreak) {
    return (
      <li className="flex items-center gap-2 rounded-xl bg-felt-900/50 px-3 py-1">
        <span className="flex-1 text-sm font-bold text-felt-300">Descanso</span>
        <SmallNumber
          label={`${name}, minutos`}
          value={level.minutes}
          onChange={(value) => {
            onChange({ minutes: value });
          }}
        />
        <span className="text-xs text-ink-400">min</span>
        {remove}
      </li>
    );
  }
  return (
    <li className="flex items-center gap-1.5 rounded-xl bg-ink-850 px-2 py-1">
      <span className="w-12 shrink-0 text-xs font-bold text-ink-300">
        {name.replace('Nivel ', 'N')}
      </span>
      <SmallNumber
        label={`${name}, ciega pequeña`}
        value={level.smallBlind}
        onChange={(value) => {
          onChange({ smallBlind: value });
        }}
      />
      <SmallNumber
        label={`${name}, ciega grande`}
        value={level.bigBlind}
        onChange={(value) => {
          onChange({ bigBlind: value });
        }}
      />
      <SmallNumber
        label={`${name}, ante`}
        value={level.ante}
        onChange={(value) => {
          onChange({ ante: value });
        }}
      />
      <SmallNumber
        label={`${name}, minutos`}
        value={level.minutes}
        onChange={(value) => {
          onChange({ minutes: value });
        }}
      />
      {remove}
    </li>
  );
}

/** Un número entero corto dentro de una fila; vacío cuenta como 0 (y la validación lo atrapa). */
function SmallNumber({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}): React.JSX.Element {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={value === 0 ? '' : groupThousands(value)}
        placeholder="0"
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '');
          onChange(digits.length === 0 ? 0 : Number(digits));
        }}
        className="min-h-11 w-0 min-w-0 flex-1 rounded-lg border border-white/10 bg-ink-900 px-2 text-right font-display text-sm text-ivory-50 tabular"
      />
    </>
  );
}
