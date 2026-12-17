import { formatPesos } from '@poker/core';
import { useEffect, useState } from 'react';
import type { AlarmCheck, DeviceServices, PhotoCheck } from '../device';
import type { CheckResult } from '../self-test';
import { Button } from '../ui';

export interface DiagnosticsScreenProps {
  /** Corre el autodiagnóstico; se inyecta para poder probar la pantalla sin SQLite. */
  readonly runSelfTest: () => Promise<CheckResult[]>;
  /** La cámara y las alarmas del celular. En la web no hay. */
  readonly device?: DeviceServices | undefined;
  /** Volver a Ajustes. */
  readonly onBack?: () => void;
}

type State =
  | { readonly kind: 'running' }
  | { readonly kind: 'done'; readonly results: CheckResult[] }
  | { readonly kind: 'crashed'; readonly message: string };

export function DiagnosticsScreen({
  runSelfTest,
  device,
  onBack,
}: DiagnosticsScreenProps): React.JSX.Element {
  const [state, setState] = useState<State>({ kind: 'running' });

  useEffect(() => {
    let active = true;
    runSelfTest().then(
      (results) => {
        if (active) setState({ kind: 'done', results });
      },
      (error: unknown) => {
        if (active) setState({ kind: 'crashed', message: String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [runSelfTest]);

  return (
    <div className="flex flex-col gap-6">
      {onBack === undefined ? null : (
        <Button variant="ghost" onClick={onBack}>
          ← Ajustes
        </Button>
      )}
      <p className="text-sm text-ink-300">
        Revisa que la base, la cámara y las alarmas funcionen en este celular. Así se ven los
        montos: {formatPesos(1_250_000)}
      </p>

      <Card id="autodiagnostico" title="La base de datos">
        <SelfTestBody state={state} />
      </Card>

      <Card id="foto" title="Foto">
        {device === undefined ? (
          <OnlyOnPhone />
        ) : (
          <DeviceAction
            label="Tomar foto de prueba"
            run={() => device.takeAndStorePhoto()}
            render={(photo) => <PhotoResult photo={photo} />}
          />
        )}
      </Card>

      <Card id="alarmas" title="Alarmas">
        {device === undefined ? (
          <OnlyOnPhone />
        ) : (
          <>
            <ExactAlarms device={device} />
            <p className="mb-3 text-sm text-ink-300">
              Programa tres notificaciones seguidas, la primera en 30 segundos. Apaga la pantalla y
              espera: deben sonar las tres.
            </p>
            <DeviceAction
              label="Programar 3 alarmas"
              run={() => device.scheduleTestAlarms()}
              render={(alarms) => <AlarmResult alarms={alarms} />}
            />
            <SamsungTips />
          </>
        )}
      </Card>
    </div>
  );
}

function Card({
  id,
  title,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <section aria-labelledby={id} className="surface p-4">
      <h2 id={id} className="mb-3 font-display text-lg font-bold text-ivory-50">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Desde Android 14 la app no puede poner alarmas exactas hasta que el usuario lo permita. Sin ese
 * permiso el reloj del torneo puede sonar tarde, así que se pide aquí, con calma, antes de la noche.
 */
function ExactAlarms({ device }: { readonly device: DeviceServices }): React.JSX.Element | null {
  const [allowed, setAllowed] = useState<boolean | 'unknown'>('unknown');
  useEffect(() => {
    let alive = true;
    device.exactAlarmsAllowed().then(
      (value) => {
        if (alive) setAllowed(value);
      },
      () => {
        if (alive) setAllowed('unknown');
      },
    );
    return () => {
      alive = false;
    };
  }, [device]);
  if (allowed === 'unknown') return null;
  if (allowed) {
    return (
      <p className="mb-3 text-sm text-felt-300">✅ Android deja sonar las alarmas a tiempo.</p>
    );
  }
  return (
    <div className="mb-4 space-y-2">
      <p className="text-sm text-chip-300">
        ⚠️ Android todavía no deja a la app poner alarmas exactas: el reloj del torneo puede sonar
        tarde.
      </p>
      <Button
        variant="secondary"
        onClick={() => {
          device.allowExactAlarms().then(setAllowed, () => undefined);
        }}
      >
        Permitir alarmas a tiempo
      </Button>
    </div>
  );
}

function OnlyOnPhone(): React.JSX.Element {
  return <p className="text-sm text-ink-300">Solo en el celular.</p>;
}

type ActionState<T> =
  | { readonly kind: 'idle' }
  | { readonly kind: 'working' }
  | { readonly kind: 'done'; readonly value: T }
  | { readonly kind: 'failed'; readonly message: string };

/** Un botón que corre algo del celular y muestra el resultado o el error. */
function DeviceAction<T>({
  label,
  run,
  render,
}: {
  readonly label: string;
  readonly run: () => Promise<T>;
  readonly render: (value: T) => React.ReactNode;
}): React.JSX.Element {
  const [state, setState] = useState<ActionState<T>>({ kind: 'idle' });
  const start = (): void => {
    setState({ kind: 'working' });
    run().then(
      (value) => {
        setState({ kind: 'done', value });
      },
      (error: unknown) => {
        setState({
          kind: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
      },
    );
  };
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={start}
        disabled={state.kind === 'working'}
        className="min-h-13 w-full rounded-2xl bg-gradient-to-b from-felt-500 to-felt-700 px-4 font-bold text-ivory-50 transition-transform active:scale-[0.97] disabled:opacity-60"
      >
        {state.kind === 'working' ? 'Un momento…' : label}
      </button>
      {state.kind === 'done' && render(state.value)}
      {state.kind === 'failed' && (
        <p role="alert" className="text-chip-300">
          {state.message}
        </p>
      )}
    </div>
  );
}

function PhotoResult({ photo }: { readonly photo: PhotoCheck }): React.JSX.Element {
  return (
    <div className="space-y-1 text-sm">
      <p className={photo.verified ? 'text-felt-300' : 'text-chip-300'}>
        {photo.verified
          ? '✅ Foto guardada y verificada.'
          : '❌ La foto guardada no coincide con la tomada.'}
      </p>
      <p className="break-all font-mono text-xs text-ink-300">SHA-256: {photo.sha256}</p>
      <p className="break-all text-xs text-ink-300">
        {photo.path} · {Math.round(photo.bytes / 1024)} KB
      </p>
    </div>
  );
}

const TIME = new Intl.DateTimeFormat('es-CO', {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'America/Bogota',
});

function AlarmResult({ alarms }: { readonly alarms: AlarmCheck }): React.JSX.Element {
  return (
    <div className="space-y-1 text-sm">
      <p className="text-felt-300">
        ✅ Programadas: {alarms.at.map((when) => TIME.format(when)).join(', ')}.
      </p>
      {alarms.warnings.map((warning) => (
        <p key={warning} className="text-chip-300">
          ⚠️ {warning}
        </p>
      ))}
    </div>
  );
}

/** Lo que hay que ajustar en un Samsung para que las alarmas suenen con la pantalla apagada. */
function SamsungTips(): React.JSX.Element {
  return (
    <details className="mt-4 text-sm text-ivory-300">
      <summary className="cursor-pointer font-semibold">¿No sonaron? Ajustes del Samsung</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>
          Ajustes → Aplicaciones → Cuentas Póker → Batería → <b>Sin restricciones</b>.
        </li>
        <li>
          Ajustes → Batería → Límites de uso en segundo plano: que Cuentas Póker <b>no</b> esté en
          “Aplicaciones en suspensión”.
        </li>
        <li>
          Ajustes → Aplicaciones → Cuentas Póker → Notificaciones: permitidas, y la categoría
          “Alarmas del torneo” con sonido.
        </li>
        <li>
          Ajustes → Aplicaciones → Cuentas Póker → <b>Alarmas y recordatorios</b>: permitido.
        </li>
        <li>
          Sube el <b>volumen de alarma</b> (el del despertador): las alarmas del torneo usan ese, no
          el de notificaciones.
        </li>
        <li>Que el modo No molestar no esté activo durante la prueba.</li>
      </ol>
    </details>
  );
}

function SelfTestBody({ state }: { readonly state: State }): React.JSX.Element {
  switch (state.kind) {
    case 'running':
      return <p role="status">Revisando la base de datos…</p>;
    case 'crashed':
      return (
        <p role="alert" className="text-chip-300">
          No se pudo abrir la base de datos: {state.message}
        </p>
      );
    case 'done': {
      const failed = state.results.filter((r) => !r.ok).length;
      return (
        <>
          <p role="status" className={failed === 0 ? 'text-felt-300' : 'text-chip-300'}>
            {failed === 0
              ? `Todo bien: ${state.results.length} de ${state.results.length} chequeos pasaron.`
              : `Fallaron ${failed} de ${state.results.length} chequeos.`}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {state.results.map((result) => (
              <li key={result.name} className="flex gap-2">
                <span aria-hidden="true">{result.ok ? '✅' : '❌'}</span>
                <span>
                  {result.name}
                  {result.detail !== null && (
                    <span className="block text-chip-300">{result.detail}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      );
    }
  }
}
