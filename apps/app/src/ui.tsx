import { formatPesos } from '@poker/core';
import { useId, useState, type ReactNode } from 'react';

/**
 * Piezas de interfaz compartidas. Botones y campos grandes: la app se usa en la mesa, con una mano y
 * rápido.
 */

type ButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-emerald-400 text-emerald-950 active:bg-emerald-300',
  secondary: 'border border-emerald-600 text-emerald-50 active:bg-emerald-900',
  danger: 'bg-red-500 text-white active:bg-red-400',
};

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  type = 'button',
}: {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  readonly type?: 'button' | 'submit';
}): React.JSX.Element {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`min-h-12 w-full rounded-xl px-4 py-3 text-base font-semibold disabled:opacity-50 ${VARIANTS[variant]}`}
    >
      {children}
    </button>
  );
}

export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): React.JSX.Element {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-2xl bg-emerald-900/60 p-4">
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function ErrorText({ message }: { readonly message: string | null }): React.JSX.Element {
  return (
    <p role="alert" className="min-h-5 text-sm font-medium text-red-300">
      {message ?? ''}
    </p>
  );
}

const INPUT =
  'min-h-12 w-full rounded-xl border border-emerald-700 bg-emerald-950 px-3 text-base text-emerald-50 placeholder:text-emerald-600 focus:border-emerald-300 focus:outline-none';

export function TextField({
  label,
  value,
  onChange,
  hint,
  inputMode,
  autoComplete = 'off',
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly hint?: string;
  readonly inputMode?: 'text' | 'tel' | 'numeric';
  readonly autoComplete?: string;
}): React.JSX.Element {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-emerald-200">
        {label}
      </label>
      <input
        id={id}
        className={INPUT}
        value={value}
        inputMode={inputMode}
        autoComplete={autoComplete}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {hint === undefined ? null : <p className="text-xs text-emerald-400">{hint}</p>}
    </div>
  );
}

/** Solo dígitos, sin ceros a la izquierda. `null` si está vacío. */
export function parseWholeNumber(text: string): number | null {
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (digits.length === 0) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** El número con puntos de miles, como se escribe en Colombia: 100.000. */
export function groupThousands(value: number): string {
  return formatPesos(value).replace('$', '');
}

/**
 * Un campo de pesos enteros (o de fichas): solo acepta dígitos y los muestra con puntos de miles
 * mientras se escriben.
 */
export function NumberField({
  label,
  value,
  onChange,
  hint,
  prefix = '$',
}: {
  readonly label: string;
  readonly value: number | null;
  readonly onChange: (value: number | null) => void;
  readonly hint?: string;
  readonly prefix?: string;
}): React.JSX.Element {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-emerald-200">
        {label}
      </label>
      <div className="flex items-center gap-2">
        {prefix.length > 0 ? <span className="text-emerald-300">{prefix}</span> : null}
        <input
          id={id}
          className={INPUT}
          inputMode="numeric"
          autoComplete="off"
          value={value === null ? '' : groupThousands(value)}
          onChange={(event) => {
            onChange(parseWholeNumber(event.target.value));
          }}
        />
      </div>
      {hint === undefined ? null : <p className="text-xs text-emerald-400">{hint}</p>}
    </div>
  );
}

export const PIN_LENGTH = 4;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'borrar'] as const;

/**
 * Teclado para el PIN de 4 dígitos. Al completar los 4 llama a `onComplete`; si devuelve un mensaje de
 * error, lo muestra y limpia para intentar de nuevo. El PIN nunca se muestra. Si el flujo cambia de
 * teclado, el nuevo se monta con otra `key` y recibe el error en `initialError`.
 */
export function PinPad({
  title,
  onComplete,
  initialError = null,
}: {
  readonly title: string;
  readonly onComplete: (pin: string) => Promise<string | null>;
  /** Un error del paso anterior, cuando un flujo cambia de teclado (por ejemplo, "No coinciden"). */
  readonly initialError?: string | null;
}): React.JSX.Element {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const press = (key: (typeof KEYS)[number]): void => {
    if (busy) return;
    if (key === 'borrar') {
      setPin((current) => current.slice(0, -1));
      return;
    }
    const next = pin + key;
    if (next.length > PIN_LENGTH) return;
    setPin(next);
    setError(null);
    if (next.length === PIN_LENGTH) {
      setBusy(true);
      onComplete(next).then(
        (message) => {
          setBusy(false);
          setPin('');
          setError(message);
        },
        (failure: unknown) => {
          setBusy(false);
          setPin('');
          setError(String(failure));
        },
      );
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <h2 className="text-center text-lg font-semibold">{title}</h2>
      <div
        aria-label={`${String(pin.length)} de ${String(PIN_LENGTH)} dígitos`}
        className="flex gap-3"
        role="img"
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span
            key={index}
            className={`h-4 w-4 rounded-full border-2 border-emerald-300 ${index < pin.length ? 'bg-emerald-300' : ''}`}
          />
        ))}
      </div>
      <ErrorText message={busy ? null : error} />
      <div className="grid w-full max-w-xs grid-cols-3 gap-3">
        {KEYS.map((key, index) =>
          key === '' ? (
            <span key={index} />
          ) : (
            <button
              key={key}
              type="button"
              disabled={busy}
              onClick={() => {
                press(key);
              }}
              className="min-h-16 rounded-2xl bg-emerald-900 text-2xl font-semibold active:bg-emerald-700 disabled:opacity-50"
            >
              {key === 'borrar' ? <span className="text-base">Borrar</span> : key}
            </button>
          ),
        )}
      </div>
      {busy ? (
        <p role="status" className="text-sm text-emerald-300">
          Revisando…
        </p>
      ) : null}
    </div>
  );
}
