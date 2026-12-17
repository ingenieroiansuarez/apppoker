import { getSettings, type Dependencies } from '@poker/application';
import { MotionConfig, motion } from 'motion/react';
import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BackupsProvider,
  createBackups,
  localMemory,
  webBackupFiles,
  type BackupFiles,
  type BackupMemory,
} from './backups';
import { ChipMark, Icon, Splash, splashSeenBefore, type IconName } from './brand';
import { ContactsProvider, type ContactPicker } from './contacts';
import { DepsProvider, PhotosProvider } from './deps-context';
import { HandOverModeProvider } from './hand-over-mode';
import { BlindAlarmsProvider, type BlindAlarms } from './blind-alarms';
import { ScreenAwakeProvider, type ScreenAwake } from './keep-awake';
import { BACK_LEVEL, useBackHandler } from './back-button';
import { useScreenChange } from './screen-change';
import { haptic } from './haptics';
import { ease, spring } from './motion-tokens';
import type { DeviceServices } from './device';
import type { Photos } from './photos';
import { DiagnosticsScreen } from './screens/diagnostics-screen';
import { PinSetupScreen } from './screens/pin-setup-screen';
import { PlayersScreen } from './screens/players-screen';
import { SessionsScreen } from './screens/sessions-screen';
import { SettingsScreen } from './screens/settings-screen';
import { UnlockScreen } from './screens/unlock-screen';
import type { CheckResult } from './self-test';

export interface AppProps {
  readonly deps: Dependencies;
  /** La cámara, la galería y las fotos guardadas. */
  readonly photos: Photos;
  /** Corre el autodiagnóstico en bases aparte; se inyecta para probar sin SQLite. */
  readonly runSelfTest: () => Promise<CheckResult[]>;
  /** La cámara y las alarmas del celular. En la web no hay. */
  readonly device?: DeviceServices | undefined;
  /** Los contactos del celular para llenar los jugadores. En la web no hay. */
  readonly contacts?: ContactPicker | null;
  /** Pantalla encendida con una mesa abierta; en la web, null. */
  readonly screenAwake?: ScreenAwake | null;
  /** Las alarmas del reloj de ciegas (en la web no hay). */
  readonly blindAlarms?: BlindAlarms | null;
  /** Dónde quedan los respaldos. En el celular, Documentos/CuentasPoker; en la web, descargas. */
  readonly backupFiles?: BackupFiles;
  readonly backupMemory?: BackupMemory;
  /** La animación de entrada. En las pruebas va apagada. */
  readonly showSplash?: boolean;
}

const TABS: readonly { readonly id: TabId; readonly label: string; readonly icon: IconName }[] = [
  { id: 'sessions', label: 'Mesas', icon: 'table' },
  { id: 'players', label: 'Jugadores', icon: 'players' },
  { id: 'settings', label: 'Ajustes', icon: 'settings' },
];

type TabId = 'sessions' | 'players' | 'settings' | 'diagnostics';

type Gate =
  | { readonly kind: 'loading' }
  | { readonly kind: 'crashed'; readonly message: string }
  | { readonly kind: 'create-pin' }
  | { readonly kind: 'locked' }
  | { readonly kind: 'open' }
  | { readonly kind: 'change-pin' };

/** Tras este tiempo en el fondo, la app se bloquea sola. */
export const AUTO_LOCK_MS = 60_000;

/**
 * La puerta y la navegación: sin PIN de banquero se crea uno; con PIN, la app arranca bloqueada.
 * Abierta, muestra las pestañas abajo, a la mano del pulgar.
 */
export function App({
  deps,
  photos,
  runSelfTest,
  device,
  contacts = null,
  screenAwake = null,
  blindAlarms = null,
  backupFiles = webBackupFiles,
  backupMemory = localMemory,
  showSplash = false,
}: AppProps): React.JSX.Element {
  const backups = useMemo(
    () => createBackups(deps, backupFiles, backupMemory),
    [deps, backupFiles, backupMemory],
  );
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });
  const [splash, setSplash] = useState(showSplash);
  const [shortSplash] = useState(() => showSplash && splashSeenBefore());
  const [tab, setTab] = useState<TabId>('sessions');
  useScreenChange(`${gate.kind}:${tab}`);
  useBackHandler(
    BACK_LEVEL.app,
    gate.kind === 'change-pin'
      ? () => {
          setGate({ kind: 'open' });
        }
      : gate.kind === 'open' && tab !== 'sessions'
        ? () => {
            setTab(tab === 'diagnostics' ? 'settings' : 'sessions');
          }
        : null,
  );
  const [handOverHolds, setHandOverHolds] = useState(0);
  const holdHandOver = useCallback(() => {
    setHandOverHolds((count) => count + 1);
    return () => {
      setHandOverHolds((count) => count - 1);
    };
  }, []);

  useEffect(() => {
    let active = true;
    getSettings(deps).then(
      (settings) => {
        if (active) setGate({ kind: settings.banker.pin === null ? 'create-pin' : 'locked' });
      },
      (error: unknown) => {
        if (active) setGate({ kind: 'crashed', message: String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [deps]);

  // Respaldo automático: al abrir, cada dos minutos y cuando la app se va al fondo, si algo cambió.
  const isOpen = gate.kind === 'open';
  useEffect(() => {
    if (!isOpen || backups === null) return;
    const save = (): void => {
      void backups.autoSave();
    };
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') save();
    };
    save();
    const timer = window.setInterval(save, 120_000);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [isOpen, backups]);

  // Bloqueo solo (docs/01): si la app pasa más de un minuto en el fondo, pide otra vez el PIN.
  useEffect(() => {
    if (!isOpen) return;
    let hiddenAt: number | null = null;
    const onChange = (): void => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        const away = Date.now() - hiddenAt;
        hiddenAt = null;
        if (away > AUTO_LOCK_MS || away < 0) setGate({ kind: 'locked' });
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
    };
  }, [isOpen]);

  return (
    <MotionConfig reducedMotion="user">
      <BackupsProvider value={backups}>
        <DepsProvider value={deps}>
          <PhotosProvider value={photos}>
            <ContactsProvider value={contacts}>
              <ScreenAwakeProvider value={screenAwake}>
                <BlindAlarmsProvider value={blindAlarms}>
                  <HandOverModeProvider value={holdHandOver}>
                    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
                      <header className="flex items-center gap-3 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3">
                        <ChipMark size={36} />
                        <h1 className="font-display text-xl font-extrabold tracking-tight text-ivory-50">
                          Cuentas <span className="text-chip-400">Póker</span>
                        </h1>
                      </header>
                      <main className="flex-1 px-4 pb-32">
                        <Body
                          gate={gate}
                          setGate={setGate}
                          tab={tab}
                          setTab={setTab}
                          runSelfTest={runSelfTest}
                          device={device}
                        />
                      </main>
                      {gate.kind === 'open' && handOverHolds === 0 ? (
                        <nav
                          aria-label="Secciones"
                          className="fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                        >
                          <ul className="mx-auto flex max-w-md rounded-3xl border border-white/[0.07] bg-ink-950/95 p-1.5 shadow-[0_-10px_40px_-10px_rgb(0_0_0/0.9)]">
                            {TABS.map((item) => {
                              // "Revisar el celular" vive dentro de Ajustes (revisión de QA, punto 27).
                              const current =
                                tab === item.id ||
                                (tab === 'diagnostics' && item.id === 'settings');
                              return (
                                <li key={item.id} className="flex-1">
                                  <button
                                    type="button"
                                    aria-current={current ? 'page' : undefined}
                                    onClick={() => {
                                      if (!current) haptic('select');
                                      setTab(item.id);
                                    }}
                                    className={`relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 text-[0.6875rem] font-bold transition-colors ${current ? 'text-ivory-50' : 'text-ink-400'}`}
                                  >
                                    {current ? (
                                      <motion.span
                                        layoutId="tab-indicator"
                                        className="absolute top-1.5 left-1/2 h-8 w-14 -translate-x-1/2 rounded-full bg-chip-500/20 ring-1 ring-chip-400/45"
                                        transition={spring.snappy}
                                      />
                                    ) : null}
                                    <motion.span
                                      className={`relative flex h-8 items-center ${current ? 'text-chip-300' : ''}`}
                                      animate={current ? { y: [0, -3, 0] } : { y: 0 }}
                                      transition={{ duration: 0.26, ease: ease.out }}
                                    >
                                      <Icon name={item.icon} size={22} />
                                    </motion.span>
                                    <span className="relative">{item.label}</span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </nav>
                      ) : null}
                    </div>
                    {splash ? (
                      <Splash
                        short={shortSplash}
                        onDone={() => {
                          setSplash(false);
                        }}
                      />
                    ) : null}
                  </HandOverModeProvider>
                </BlindAlarmsProvider>
              </ScreenAwakeProvider>
            </ContactsProvider>
          </PhotosProvider>
        </DepsProvider>
      </BackupsProvider>
    </MotionConfig>
  );
}

function Body({
  gate,
  setGate,
  tab,
  setTab,
  runSelfTest,
  device,
}: {
  readonly gate: Gate;
  readonly setGate: (gate: Gate) => void;
  readonly tab: TabId;
  readonly setTab: (tab: TabId) => void;
  readonly runSelfTest: () => Promise<CheckResult[]>;
  readonly device: DeviceServices | undefined;
}): React.JSX.Element {
  const open = (): void => {
    setGate({ kind: 'open' });
  };
  switch (gate.kind) {
    case 'loading':
      return (
        <p role="status" className="pt-8 text-center text-ink-300">
          Abriendo la base…
        </p>
      );
    case 'crashed':
      return (
        <p role="alert" className="surface p-4 font-semibold text-chip-300">
          No se pudo abrir la base: {gate.message}
        </p>
      );
    case 'create-pin':
      return (
        <PinSetupScreen
          hasPin={false}
          onDone={open}
          onRestored={() => {
            setGate({ kind: 'locked' });
          }}
        />
      );
    case 'change-pin':
      return <PinSetupScreen hasPin onDone={open} onCancel={open} />;
    case 'locked':
      return <UnlockScreen onUnlocked={open} />;
    case 'open':
      switch (tab) {
        case 'sessions':
          return <SessionsScreen />;
        case 'players':
          return <PlayersScreen />;
        case 'settings':
          return (
            <SettingsScreen
              onChangePin={() => {
                setGate({ kind: 'change-pin' });
              }}
              onLock={() => {
                setGate({ kind: 'locked' });
              }}
              onRestored={() => {
                setGate({ kind: 'locked' });
              }}
              onDiagnostics={() => {
                setTab('diagnostics');
              }}
            />
          );
        case 'diagnostics':
          return (
            <DiagnosticsScreen
              runSelfTest={runSelfTest}
              device={device}
              onBack={() => {
                setTab('settings');
              }}
            />
          );
      }
  }
}

/**
 * Si una pantalla se revienta, se muestra qué pasó en vez de dejar la app en negro. La plata está
 * en la base: reabrir la app no pierde nada.
 */
export class CrashScreen extends Component<
  { readonly children: ReactNode },
  { readonly message: string | null }
> {
  override state = { message: null as string | null };

  static getDerivedStateFromError(error: unknown): { message: string } {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override render(): ReactNode {
    if (this.state.message === null) return this.props.children;
    return <StartupError message={this.state.message} />;
  }
}

/** La pantalla de error de arranque o de una pantalla que falló. */
export function StartupError({ message }: { readonly message: string }): React.JSX.Element {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <ChipMark size={48} />
      <h1 className="font-display text-2xl font-extrabold text-ivory-50">Algo salió mal</h1>
      <p role="alert" className="surface p-4 font-semibold text-chip-300">
        {message}
      </p>
      <p className="text-ink-300">
        Las cuentas están guardadas en el celular. Cierra la app y ábrela otra vez. Si sigue
        pasando, no la desinstales: los respaldos automáticos están en Documentos/CuentasPoker.
      </p>
      <button
        type="button"
        className="min-h-12 rounded-2xl bg-felt-600 px-4 font-bold text-ivory-50"
        onClick={() => {
          window.location.reload();
        }}
      >
        Abrir otra vez
      </button>
    </div>
  );
}
