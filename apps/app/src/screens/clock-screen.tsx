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
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { BACK_LEVEL, useBackHandler } from '../back-button';
import { Icon, type IconName } from '../brand';
import { haptic } from '../haptics';
import { ease, spring } from '../motion-tokens';
import {
  blindsText,
  clockNotices,
  levelName,
  TEST_ALARM_SECONDS,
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
  const alarms = useBlindAlarms();
  const [busy, setBusy] = useState(false);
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
  const running = clock.status === 'running';
  const canToggle = open && clock.status !== 'idle' && !view.finished;
  const lastMinute = clock.status !== 'idle' && !view.finished && view.remainingMs <= MINUTE;
  return (
    <div className="relative flex min-h-16 w-full items-stretch overflow-hidden rounded-2xl border border-felt-500/40 bg-gradient-to-r from-felt-900/80 to-ink-850">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Reloj de ciegas: ${levelName(clock.levels, view.levelIndex)}, ${blindsText(view.level)}, quedan ${formatRemaining(view.remainingMs)}`}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left transition-transform active:scale-[0.98]"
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
        <span
          className={`font-display text-3xl font-bold tabular ${lastMinute ? 'text-chip-400' : 'text-ivory-50'} ${clock.status === 'paused' ? 'animate-[paused_1.6s_ease-in-out_infinite]' : ''}`}
        >
          {formatRemaining(view.remainingMs)}
        </span>
      </button>
      {canToggle ? (
        <button
          type="button"
          aria-label={running ? 'Pausar el reloj' : 'Seguir con el reloj'}
          disabled={busy}
          onClick={() => {
            haptic('tap');
            setBusy(true);
            void runClock(deps, {
              sessionId,
              action: { kind: running ? 'pause' : 'resume' },
            }).then(async (result) => {
              setBusy(false);
              if (!result.ok) return;
              setClock(result.value);
              // Las alarmas siguen al reloj: en pausa no suena nada.
              await syncAlarms(alarms, result.value, deps.clock.now());
            });
          }}
          className="grid w-16 shrink-0 place-items-center border-l border-white/[0.07] text-ivory-50 transition-colors active:bg-white/10 disabled:opacity-50"
        >
          <Icon name={running ? 'pause' : 'play'} size={24} />
        </button>
      ) : null}
      <div className="absolute inset-x-0 bottom-0">
        <LevelProgress
          fraction={levelFraction(view)}
          warn={lastMinute}
          isBreak={view.level.isBreak}
          thin
        />
      </div>
    </div>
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
          onTestAlarm={
            alarms === null
              ? undefined
              : async () => {
                  try {
                    await alarms.test();
                    return null;
                  } catch (failure) {
                    return failure instanceof Error ? failure.message : String(failure);
                  }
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
  onTestAlarm,
  onEdit,
}: {
  readonly clock: SessionClock;
  readonly alarmState: AlarmState;
  readonly onAction: (action: ClockAction) => Promise<string | null>;
  readonly onAllowExact: (() => Promise<void>) | undefined;
  readonly onTestAlarm: (() => Promise<string | null>) | undefined;
  readonly onEdit: () => void;
}): React.JSX.Element {
  const now = useNow(clock.status === 'running');
  const jumped = useClockJump(clock.status === 'running');
  const reduce = useReducedMotion() === true;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = viewClock(clock, now);
  const started = clock.status !== 'idle';
  const lastMinute = started && !view.finished && view.remainingMs <= MINUTE;
  const seconds = Math.ceil(view.remainingMs / 1000);
  useLevelChangeHaptic(view.levelIndex, clock.status === 'running', view.level.isBreak);
  useCountdownHaptic(seconds, clock.status === 'running' && !view.finished);

  const act = (action: ClockAction): void => {
    void runBusy(setBusy, setError, () => onAction(action));
  };

  const main: { label: string; icon: 'play' | 'pause'; action: ClockAction } | null =
    clock.status === 'idle'
      ? { label: 'Arrancar el reloj', icon: 'play', action: { kind: 'start' } }
      : clock.status === 'running'
        ? view.finished
          ? null
          : { label: 'Pausar', icon: 'pause', action: { kind: 'pause' } }
        : { label: 'Seguir', icon: 'play', action: { kind: 'resume' } };

  return (
    <>
      <section
        aria-label="Nivel actual"
        className={`surface relative flex flex-col items-center gap-1 overflow-hidden p-5 text-center ${view.level.isBreak ? 'border-felt-500/50' : ''} ${lastMinute && seconds <= 10 ? 'animate-blocked' : ''}`}
      >
        {/* El destello de "¡subieron las ciegas!": rojo, o verde si empieza el descanso. */}
        {started && !reduce ? (
          <motion.span
            key={view.levelIndex}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${view.level.isBreak ? 'bg-felt-500' : 'bg-chip-500'}`}
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: ease.out }}
          />
        ) : null}
        <div className="relative flex items-center gap-2">
          <span className="text-sm font-bold tracking-wide text-ivory-300">
            {levelName(clock.levels, view.levelIndex)}
          </span>
          {clock.status === 'running' && !view.finished ? null : (
            <Badge tone={view.finished ? 'blocked' : 'muted'}>
              {statusText(view).toUpperCase()}
            </Badge>
          )}
        </div>
        <div className="relative h-11 w-full overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.p
              key={view.levelIndex}
              className="absolute inset-x-0 font-display text-4xl font-bold text-ivory-50 tabular"
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -40, opacity: 0 }}
              transition={spring.panel}
            >
              {blindsText(view.level)}
            </motion.p>
          </AnimatePresence>
        </div>
        <motion.p
          key={lastMinute ? seconds : 'steady'}
          role="timer"
          aria-label={`Quedan ${formatRemaining(view.remainingMs)}`}
          initial={lastMinute && !reduce ? { scale: 1 } : false}
          animate={lastMinute && !reduce ? { scale: [1, 1.035, 1] } : { scale: 1 }}
          transition={{ duration: 0.3, ease: ease.out }}
          className={`relative font-display text-[5.5rem] leading-none font-bold tabular ${
            lastMinute ? 'text-chip-400' : 'text-ivory-50'
          } ${clock.status === 'paused' ? 'animate-[paused_1.6s_ease-in-out_infinite]' : ''}`}
        >
          {formatRemaining(view.remainingMs)}
        </motion.p>
        <LevelProgress
          fraction={levelFraction(view)}
          warn={lastMinute}
          isBreak={view.level.isBreak}
        />
        <p className="relative mt-1 text-sm text-ink-300">
          {view.nextLevel === null
            ? 'Es el último nivel.'
            : `Después: ${view.nextLevel.isBreak ? `descanso de ${minutes(view.nextLevel)}` : blindsText(view.nextLevel)}`}
        </p>
      </section>

      {/* El mando: anterior, el botón grande de arrancar o pausar, y siguiente. */}
      <div className="flex items-center justify-center gap-5">
        {started ? (
          <RoundButton
            label="← Nivel anterior"
            icon="prev"
            disabled={busy}
            onClick={() => {
              act({ kind: 'previous' });
            }}
          />
        ) : null}
        {main === null ? (
          <span className="size-20" />
        ) : (
          <RoundButton
            label={main.label}
            icon={main.icon}
            big
            tone={clock.status === 'running' ? 'dark' : 'brand'}
            disabled={busy}
            onClick={() => {
              act(main.action);
            }}
          />
        )}
        {started ? (
          <RoundButton
            label="Siguiente nivel →"
            icon="next"
            disabled={busy || view.finished}
            onClick={() => {
              act({ kind: 'skip' });
            }}
          />
        ) : null}
      </div>
      {started ? (
        <div className="grid grid-cols-2 gap-2">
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
      <AlarmCard
        state={alarmState}
        warningSeconds={clock.warningSeconds}
        onAllowExact={onAllowExact}
        onTest={onTestAlarm}
      />

      <Section title="Niveles">
        <ol className="flex flex-col gap-1">
          {clock.levels.map((level, index) => (
            <li
              key={index}
              aria-current={index === view.levelIndex ? 'step' : undefined}
              className={`relative flex justify-between rounded-xl px-3 py-2 text-sm ${
                index === view.levelIndex
                  ? 'font-bold text-ivory-50'
                  : index < view.levelIndex
                    ? 'text-ink-400'
                    : 'text-ivory-200'
              }`}
            >
              {index === view.levelIndex ? (
                <motion.span
                  layoutId="level-active"
                  className={`absolute inset-0 rounded-xl ${level.isBreak ? 'bg-felt-700' : 'bg-felt-800'} ring-1 ring-felt-500/40`}
                  transition={spring.panel}
                />
              ) : null}
              <span className="relative">
                {level.isBreak
                  ? '☕ Descanso'
                  : `${levelName(clock.levels, index)} · ${blindsText(level)}`}
              </span>
              <span className="relative tabular">{minutes(level)}</span>
            </li>
          ))}
        </ol>
        <div className="pt-4">
          <Button variant="secondary" icon="settings" onClick={onEdit}>
            Cambiar las ciegas
          </Button>
        </div>
      </Section>
    </>
  );
}

/** Qué parte del nivel ya pasó (0 al empezar, 1 al terminar). */
function levelFraction(view: ClockView): number {
  const total = view.level.minutes * MINUTE;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - view.remainingMs / total));
}

/** La mecha del nivel: se consume de izquierda a derecha. Solo anima `transform`. */
function LevelProgress({
  fraction,
  warn,
  isBreak,
  thin = false,
}: {
  readonly fraction: number;
  readonly warn: boolean;
  readonly isBreak: boolean;
  readonly thin?: boolean;
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={`relative w-full overflow-hidden rounded-full bg-ink-700/80 ${thin ? 'h-1' : 'mt-3 h-1.5'}`}
    >
      <motion.div
        className={`absolute inset-0 origin-left rounded-full ${warn ? 'bg-chip-500' : isBreak ? 'bg-felt-300' : 'bg-felt-400'}`}
        initial={false}
        animate={{ scaleX: 1 - fraction }}
        transition={{ duration: 0.5, ease: 'linear' }}
      />
    </div>
  );
}

/** Un botón redondo del mando del reloj. El nombre accesible es el texto; se ve el ícono. */
function RoundButton({
  label,
  icon,
  onClick,
  disabled = false,
  big = false,
  tone = 'dark',
}: {
  readonly label: string;
  readonly icon: IconName;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly big?: boolean;
  readonly tone?: 'dark' | 'brand';
}): React.JSX.Element {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          haptic(big ? 'land' : 'tap');
          onClick();
        }}
        className={`btn-chip ${tone === 'brand' ? 'btn-brand' : 'btn-secondary'} rounded-full! ${big ? 'size-20' : 'size-14'}`}
      >
        <span aria-hidden="true" className="btn-edge rounded-full" />
        <span className="btn-front h-full min-h-0! rounded-full p-0!">
          <Icon name={icon} size={big ? 34 : 24} />
        </span>
      </button>
      <span aria-hidden="true" className="text-[0.6875rem] font-bold text-ink-300">
        {label.replace(/[←→]/g, '').trim()}
      </span>
    </div>
  );
}

/** Una vibración de aviso cuando el nivel cambia solo, con el reloj corriendo. */
function useLevelChangeHaptic(levelIndex: number, running: boolean, isBreak: boolean): void {
  const shown = useRef(levelIndex);
  useEffect(() => {
    if (shown.current === levelIndex) return;
    shown.current = levelIndex;
    if (running) haptic(isBreak ? 'success' : 'warning');
  }, [levelIndex, running, isBreak]);
}

/** Un toque suave en 3, 2 y 1 antes de subir las ciegas. */
function useCountdownHaptic(seconds: number, running: boolean): void {
  useEffect(() => {
    if (running && seconds >= 1 && seconds <= 3) haptic('tap');
  }, [seconds, running]);
}

/**
 * Las alarmas, en su propia tarjeta: cómo quedaron, el aviso previo y un botón para oír la prueba
 * (pedido del dueño: en la mesa sencilla no se encontraban).
 */
function AlarmCard({
  state,
  warningSeconds,
  onAllowExact,
  onTest,
}: {
  readonly state: AlarmState;
  readonly warningSeconds: number;
  readonly onAllowExact: (() => Promise<void>) | undefined;
  readonly onTest: (() => Promise<string | null>) | undefined;
}): React.JSX.Element {
  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState<string | null>(null);
  return (
    <Section title="Alarmas" aside={<Icon name="bell" size={20} className="text-felt-300" />}>
      <div className="flex flex-col gap-3">
        <AlarmLine state={state} onAllowExact={onAllowExact} />
        <p className="text-sm text-ink-300">
          {warningSeconds === 0
            ? 'Suena al cambiar de nivel, sin aviso antes.'
            : `Suena ${String(warningSeconds / 60)} min antes de cada cambio y al cambiar de nivel.`}{' '}
          El aviso previo se cambia en «Cambiar las ciegas».
        </p>
        {onTest === undefined ? null : (
          <>
            <Button
              variant="secondary"
              icon="bell"
              busy={testing}
              onClick={() => {
                void runBusy(setTesting, setTestNote, async () => {
                  const failed = await onTest();
                  return (
                    failed ??
                    `Suena en ${String(TEST_ALARM_SECONDS)} segundos: apaga la pantalla para probar.`
                  );
                });
              }}
            >
              Probar la alarma
            </Button>
            {testNote === null ? null : (
              <p role="status" className="text-sm font-semibold text-felt-300">
                {testNote}
              </p>
            )}
          </>
        )}
      </div>
    </Section>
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
        <p className="mb-3 text-xs text-ink-300">Puedes cambiar cualquier nivel.</p>
        <div
          aria-hidden="true"
          className="sticky top-0 z-10 mb-1 grid grid-cols-[1.75rem_1.25fr_1.25fr_0.8fr_0.7fr_2.75rem] items-center gap-1 bg-ink-900/95 px-1.5 py-1 text-[0.6875rem] font-bold tracking-wide text-ink-300 uppercase"
        >
          <span>N</span>
          <span className="text-right">Pequeña</span>
          <span className="text-right">Grande</span>
          <span className="text-right">Ante</span>
          <span className="text-right">Min</span>
          <span />
        </div>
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
        <span className="flex-1 text-sm font-bold text-felt-300">☕ Descanso</span>
        <span className="w-20">
          <SmallNumber
            label={`${name}, minutos`}
            value={level.minutes}
            onChange={(value) => {
              onChange({ minutes: value });
            }}
          />
        </span>
        <span className="text-xs text-ink-400">min</span>
        {remove}
      </li>
    );
  }
  return (
    <li className="grid grid-cols-[1.75rem_1.25fr_1.25fr_0.8fr_0.7fr_2.75rem] items-center gap-1 rounded-xl bg-ink-850 px-1.5 py-1">
      <span className="text-xs font-bold text-ink-300">{name.replace('Nivel ', '')}</span>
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
        className="min-h-11 w-full min-w-0 rounded-lg border border-white/10 bg-ink-950/80 px-1.5 text-right font-display text-[0.8125rem] text-ivory-50 tabular shadow-[inset_0_1px_2px_rgb(0_0_0/0.6)] focus:border-chip-400 focus:outline-none"
      />
    </>
  );
}
