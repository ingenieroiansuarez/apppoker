import { formatPesos } from '@poker/core';
import { useEffect, useState } from 'react';
import type { CheckResult } from './self-test';

export interface AppProps {
  /** Corre el autodiagnóstico; se inyecta para poder probar la pantalla sin SQLite. */
  readonly runSelfTest: () => Promise<CheckResult[]>;
}

type State =
  | { readonly kind: 'running' }
  | { readonly kind: 'done'; readonly results: CheckResult[] }
  | { readonly kind: 'crashed'; readonly message: string };

export function App({ runSelfTest }: AppProps): React.JSX.Element {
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
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-6 text-emerald-50">
      <header>
        <h1 className="text-2xl font-bold">Cuentas Póker</h1>
        <p className="text-sm text-emerald-200">
          La plata de la noche, clara para todos. Ejemplo de monto: {formatPesos(1_250_000)}
        </p>
      </header>

      <section aria-labelledby="autodiagnostico" className="rounded-xl bg-emerald-900 p-4">
        <h2 id="autodiagnostico" className="mb-3 text-lg font-semibold">
          Autodiagnóstico
        </h2>
        <SelfTestBody state={state} />
      </section>
    </main>
  );
}

function SelfTestBody({ state }: { readonly state: State }): React.JSX.Element {
  switch (state.kind) {
    case 'running':
      return <p role="status">Revisando la base de datos…</p>;
    case 'crashed':
      return (
        <p role="alert" className="text-red-300">
          No se pudo abrir la base de datos: {state.message}
        </p>
      );
    case 'done': {
      const failed = state.results.filter((r) => !r.ok).length;
      return (
        <>
          <p role="status" className={failed === 0 ? 'text-emerald-300' : 'text-red-300'}>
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
                    <span className="block text-red-300">{result.detail}</span>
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
