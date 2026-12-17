import { getSettings, type Dependencies } from '@poker/application';
import { useEffect, useState } from 'react';
import { DepsProvider, PhotosProvider } from './deps-context';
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
}

const TABS = [
  { id: 'sessions', label: 'Mesas' },
  { id: 'players', label: 'Jugadores' },
  { id: 'settings', label: 'Ajustes' },
  { id: 'diagnostics', label: 'Diagnóstico' },
] as const;

type TabId = (typeof TABS)[number]['id'];

type Gate =
  | { readonly kind: 'loading' }
  | { readonly kind: 'crashed'; readonly message: string }
  | { readonly kind: 'create-pin' }
  | { readonly kind: 'locked' }
  | { readonly kind: 'open' }
  | { readonly kind: 'change-pin' };

/**
 * La puerta y la navegación: sin PIN de banquero se crea uno; con PIN, la app arranca bloqueada.
 * Abierta, muestra las pestañas abajo, a la mano del pulgar.
 */
export function App({ deps, photos, runSelfTest, device }: AppProps): React.JSX.Element {
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });
  const [tab, setTab] = useState<TabId>('sessions');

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

  return (
    <DepsProvider value={deps}>
      <PhotosProvider value={photos}>
        <div className="mx-auto flex min-h-dvh max-w-md flex-col text-emerald-50">
          <header className="px-4 pt-6 pb-2">
            <h1 className="text-2xl font-bold">Cuentas Póker</h1>
          </header>
          <main className="flex-1 px-4 pb-28">
            <Body
              gate={gate}
              setGate={setGate}
              tab={tab}
              runSelfTest={runSelfTest}
              device={device}
            />
          </main>
          {gate.kind === 'open' ? (
            <nav
              aria-label="Secciones"
              className="fixed inset-x-0 bottom-0 border-t border-emerald-800 bg-emerald-950 pb-[env(safe-area-inset-bottom)]"
            >
              <ul className="mx-auto flex max-w-md">
                {TABS.map((item) => (
                  <li key={item.id} className="flex-1">
                    <button
                      type="button"
                      aria-current={tab === item.id ? 'page' : undefined}
                      onClick={() => {
                        setTab(item.id);
                      }}
                      className={`min-h-14 w-full px-1 text-[13px] font-semibold ${tab === item.id ? 'text-emerald-300' : 'text-emerald-500'}`}
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </PhotosProvider>
    </DepsProvider>
  );
}

function Body({
  gate,
  setGate,
  tab,
  runSelfTest,
  device,
}: {
  readonly gate: Gate;
  readonly setGate: (gate: Gate) => void;
  readonly tab: TabId;
  readonly runSelfTest: () => Promise<CheckResult[]>;
  readonly device: DeviceServices | undefined;
}): React.JSX.Element {
  const open = (): void => {
    setGate({ kind: 'open' });
  };
  switch (gate.kind) {
    case 'loading':
      return (
        <p role="status" className="text-emerald-300">
          Abriendo la base…
        </p>
      );
    case 'crashed':
      return (
        <p role="alert" className="text-red-300">
          No se pudo abrir la base: {gate.message}
        </p>
      );
    case 'create-pin':
      return <PinSetupScreen hasPin={false} onDone={open} />;
    case 'change-pin':
      return <PinSetupScreen hasPin onDone={open} />;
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
            />
          );
        case 'diagnostics':
          return <DiagnosticsScreen runSelfTest={runSelfTest} device={device} />;
      }
  }
}
