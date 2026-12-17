import { formatPesos } from '@poker/core';
import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { tapsHeld } from './screen-change';
import { Icon, type IconName } from './brand';
import { haptic } from './haptics';

/**
 * Piezas de interfaz compartidas, dirección "Paño y ficha" (ver DESIGN.md). Botones y campos
 * grandes: la app se usa en la mesa, con una mano, rápido y con poca luz.
 */

type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'danger' | 'ghost';

/**
 * Cada botón es una ficha en relieve (pulido 17-dic-2026): un canto oscuro abajo y la cara encima. Al
 * tocarlo la cara se hunde en 40 ms y sube con un rebote corto; solo se mueve con `transform`, que el
 * WebView del celular pinta sin trabarse. Los de color llevan un brillo que cruza una vez al aparecer.
 */
const VARIANTS: Record<Exclude<ButtonVariant, 'ghost'>, string> = {
  // Verde paño: lo que suma (abrir la mesa, autorizar, guardar).
  primary: 'btn-chip btn-primary',
  // Rojo ficha: la acción principal de la marca (empezar algo nuevo).
  brand: 'btn-chip btn-brand',
  secondary: 'btn-chip btn-secondary',
  // Destructivo: borde rojo, nunca relleno, para no confundirse con la marca.
  danger: 'btn-chip btn-danger',
};

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  type = 'button',
  icon,
  size = 'md',
  busy = false,
}: {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  readonly type?: 'button' | 'submit';
  readonly icon?: IconName;
  /** `lg` para la acción principal de la pantalla. */
  readonly size?: 'md' | 'lg';
  /** Mientras corre la acción: gira una ficha en lugar del texto, sin cambiar el ancho. */
  readonly busy?: boolean;
}): React.JSX.Element {
  const content = (
    <>
      {icon === undefined ? null : <Icon name={icon} size={size === 'lg' ? 22 : 20} />}
      {children}
    </>
  );
  return (
    <button
      type={type}
      onClick={(event) => {
        // Un toque justo después de cambiar de panel es el segundo de un doble toque: se ignora.
        if (tapsHeld()) {
          event.preventDefault();
          return;
        }
        haptic(variant === 'danger' ? 'heavy' : 'tap');
        onClick?.();
      }}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={
        variant === 'ghost'
          ? 'flex min-h-11 items-center gap-2 self-start rounded-xl px-1 text-base font-bold tracking-tight text-ivory-300 transition-[color,transform] duration-150 ease-out active:scale-[0.96] active:text-ivory-50 disabled:opacity-45'
          : `w-full ${VARIANTS[variant]} ${size === 'lg' ? 'btn-lg' : ''}`
      }
    >
      {variant === 'ghost' ? (
        content
      ) : (
        <>
          <span aria-hidden="true" className="btn-edge" />
          <span className="btn-front">
            <span className="btn-label flex items-center gap-2">{content}</span>
            {busy ? (
              <span className="absolute inset-0 flex items-center justify-center">
                <ChipSpinner />
              </span>
            ) : null}
          </span>
        </>
      )}
    </button>
  );
}

/** Una ficha punteada que gira: "estoy en eso". Con movimiento reducido se queda quieta. */
export function ChipSpinner({ size = 22 }: { readonly size?: number }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="animate-spin [animation-duration:900ms]"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeDasharray="5 4.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Section({
  title,
  children,
  aside,
}: {
  readonly title: string;
  readonly children: ReactNode;
  /** Algo a la derecha del título (un conteo, un botón). */
  readonly aside?: ReactNode;
}): React.JSX.Element {
  const id = useId();
  return (
    <section aria-labelledby={id} className="surface animate-rise p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id={id} className="font-display text-lg font-bold tracking-tight text-ivory-50">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Encabezado de pantalla con botón de volver. */
export function ScreenHeader({
  title,
  backLabel,
  onBack,
  subtitle,
}: {
  readonly title: string;
  readonly backLabel?: string;
  readonly onBack?: () => void;
  readonly subtitle?: string;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      {onBack === undefined ? null : (
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 flex min-h-11 items-center gap-1 self-start pr-3 text-sm font-semibold text-ivory-300 active:text-ivory-50"
        >
          <Icon name="back" size={18} />
          {backLabel ?? 'Volver'}
        </button>
      )}
      <h2 className="font-display text-2xl font-extrabold tracking-tight text-ivory-50">{title}</h2>
      {subtitle === undefined ? null : <p className="text-sm text-ink-300">{subtitle}</p>}
    </div>
  );
}

export function ErrorText({ message }: { readonly message: string | null }): React.JSX.Element {
  return (
    <p role="alert" className="min-h-5 text-sm font-semibold text-chip-300">
      {message ?? ''}
    </p>
  );
}

/** Un aviso que confirma lo que acaba de pasar. */
export function Notice({
  text,
  tone = 'ok',
}: {
  readonly text: string | null;
  readonly tone?: 'ok' | 'warn';
}): React.JSX.Element | null {
  if (text === null) return null;
  return (
    <p
      role="status"
      className={`animate-rise flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold ${tone === 'ok' ? 'border border-felt-500/40 bg-felt-900/60 text-felt-300' : 'border border-chip-500/40 bg-chip-900/50 text-chip-300'}`}
    >
      <Icon name={tone === 'ok' ? 'check' : 'lock'} size={18} className="mt-px shrink-0" />
      <span>{text}</span>
    </p>
  );
}

/**
 * Un aviso que flota sobre la barra de abajo y no empuja la pantalla (revisión de QA, punto 12). Se va
 * solo a los pocos segundos o al tocarlo.
 */
export function Toast({
  text,
  tone = 'ok',
  onDone,
}: {
  readonly text: string | null;
  readonly tone?: 'ok' | 'warn';
  readonly onDone: () => void;
}): React.JSX.Element | null {
  useEffect(() => {
    if (text === null) return undefined;
    const timer = window.setTimeout(onDone, TOAST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text, onDone]);
  if (text === null) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 z-30 mx-auto flex max-w-md justify-center px-4">
      <button
        type="button"
        onClick={onDone}
        className="pointer-events-auto w-full text-left shadow-[0_12px_30px_-10px_rgb(0_0_0/0.9)]"
      >
        <Notice text={text} tone={tone} />
      </button>
    </div>
  );
}

const TOAST_MS = 6_000;

export function Badge({
  children,
  tone,
}: {
  readonly children: ReactNode;
  readonly tone: 'blocked' | 'muted' | 'ok';
}): React.JSX.Element {
  const tones = {
    blocked: 'bg-chip-500 text-ivory-50 animate-blocked',
    muted: 'bg-ink-700 text-ink-300',
    ok: 'bg-felt-800 text-felt-300',
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-extrabold tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

const AVATAR_TONES = [
  { face: '#e01e2f', inner: '#b81322', text: '#f3ebdd' },
  { face: '#17a85c', inner: '#0f6b3b', text: '#f3ebdd' },
  { face: '#26262c', inner: '#111113', text: '#f3ebdd' },
  { face: '#f3ebdd', inner: '#d9cdb6', text: '#8c0d19' },
] as const;

/** El color de la ficha de un jugador: siempre el mismo para el mismo nombre. */
export function avatarTone(name: string): (typeof AVATAR_TONES)[number] {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? AVATAR_TONES[0];
}

/** Las iniciales para la ficha: "Ana María" → "AM", "beto" → "B". */
export function initials(name: string): string {
  // Los jugadores por número de una mesa sencilla muestran su número: "Jugador 10" → "10".
  const numbered = /^(?:jugador\s+)?(\d{1,3})$/i.exec(name.trim());
  if (numbered?.[1] !== undefined) return numbered[1];
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => (word[0] ?? '').toLocaleUpperCase('es-CO'))
    .join('');
}

/** Cada jugador es una ficha con sus iniciales. */
export function ChipAvatar({
  name,
  size = 44,
  blocked = false,
  faded = false,
}: {
  readonly name: string;
  readonly size?: number;
  readonly blocked?: boolean;
  readonly faded?: boolean;
}): React.JSX.Element {
  const tone = avatarTone(name);
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${blocked ? 'animate-blocked' : ''} ${faded ? 'opacity-45 grayscale' : ''}`}
      style={{
        width: size,
        height: size,
        background: `repeating-conic-gradient(${tone.face} 0 30deg, ${tone.text} 30deg 45deg)`,
        boxShadow: blocked ? undefined : '0 4px 10px -4px rgb(0 0 0 / 0.8)',
      }}
    >
      <span
        className="flex items-center justify-center rounded-full font-display font-extrabold"
        style={{
          width: size * 0.74,
          height: size * 0.74,
          background: tone.inner,
          color: tone.text,
          fontSize: size * (initials(name).length > 1 ? 0.26 : 0.34),
          outline: `1.5px dashed ${tone.text}`,
          outlineOffset: -3,
        }}
      >
        {initials(name)}
      </span>
    </span>
  );
}

/** Un monto que cuenta hacia arriba (o abajo) cuando cambia. */
export function Money({
  value,
  className = '',
  as: Tag = 'span',
}: {
  readonly value: number;
  readonly className?: string;
  /** `p` cuando el monto va solo en su línea. */
  readonly as?: 'span' | 'p';
}): React.JSX.Element {
  const reduce = useReducedMotion() === true;
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce || from.current === value) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const controls = animate(from.current, value, {
      duration: 0.7,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        setShown(Math.round(latest));
      },
    });
    from.current = value;
    return () => {
      controls.stop();
    };
  }, [value, reduce]);
  return <Tag className={`tabular ${className}`}>{formatPesos(shown)}</Tag>;
}

const INPUT =
  'min-h-13 w-full rounded-2xl border border-white/10 bg-ink-950/80 px-4 text-base font-semibold text-ivory-50 placeholder:text-ink-400 transition-colors focus:border-chip-400 focus:outline-none';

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
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ivory-300">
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
      {hint === undefined ? null : <p className="text-xs text-ink-400">{hint}</p>}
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

/**
 * Lo que un campo de pesos o fichas no acepta y no debe tragarse en silencio: "3,5" no es 35 ni "-50"
 * es 50. Devuelve el aviso, o null si se puede leer como entero.
 */
export function wholeNumberProblem(text: string): string | null {
  if (/[-−]/.test(text)) return 'No puede ser negativo.';
  if (text.includes(',')) return 'Solo números enteros, sin comas.';
  return null;
}

/**
 * Corre una acción de un botón: lo deja ocupado mientras tanto y siempre lo suelta, aunque la acción
 * falle (revisión de QA, punto 16). El error de la acción, o el de la falla, queda en `setError`.
 */
export async function runBusy(
  setBusy: (busy: boolean) => void,
  setError: (error: string | null) => void,
  work: () => Promise<string | null>,
): Promise<void> {
  setBusy(true);
  try {
    setError(await work());
  } catch (failure) {
    setError(failure instanceof Error ? failure.message : String(failure));
  } finally {
    setBusy(false);
  }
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
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ivory-300">
        {label}
      </label>
      <div className="relative">
        {prefix.length > 0 ? (
          <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-display text-lg font-bold text-chip-400">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          className={`${INPUT} tabular font-display text-lg ${prefix.length > 0 ? 'pl-9' : ''}`}
          inputMode="numeric"
          autoComplete="off"
          value={value === null ? '' : groupThousands(value)}
          aria-invalid={problem !== null}
          aria-describedby={problem === null ? undefined : `${id}-problem`}
          onChange={(event) => {
            const text = event.target.value;
            const found = wholeNumberProblem(text);
            setProblem(found);
            if (found === null) onChange(parseWholeNumber(text));
          }}
        />
      </div>
      {problem === null ? null : (
        <p id={`${id}-problem`} className="text-sm font-semibold text-chip-300">
          {problem}
        </p>
      )}
      {hint === undefined ? null : <p className="text-xs text-ink-400">{hint}</p>}
    </div>
  );
}

/** Los pasos de un flujo como fichas que se van llenando. */
export function StepChips({
  steps,
  current,
}: {
  readonly steps: readonly string[];
  readonly current: number;
}): React.JSX.Element {
  return (
    <ol className="flex items-center gap-2" aria-label="Pasos">
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'now' : 'next';
        return (
          <li
            key={step}
            aria-current={state === 'now' ? 'step' : undefined}
            className="flex flex-1 flex-col items-center gap-1"
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-extrabold transition-colors duration-300 ${
                state === 'done'
                  ? 'border-felt-400 bg-felt-600 text-ivory-50'
                  : state === 'now'
                    ? 'border-chip-400 bg-chip-500 text-ivory-50'
                    : 'border-ink-600 text-ink-400'
              }`}
            >
              {state === 'done' ? <Icon name="check" size={14} /> : index + 1}
            </span>
            <span
              className={`text-[0.6875rem] font-semibold ${state === 'next' ? 'text-ink-400' : 'text-ivory-300'}`}
            >
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export const PIN_LENGTH = 4;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'borrar'] as const;

/**
 * Teclado para el PIN de 4 dígitos. Al completar los 4 llama a `onComplete`; si devuelve un mensaje de
 * error, tiembla, lo muestra y limpia para intentar de nuevo. El PIN nunca se muestra. Si el flujo
 * cambia de teclado, el nuevo se monta con otra `key` y recibe el error en `initialError`.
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
  const [shakes, setShakes] = useState(initialError === null ? 0 : 1);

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
      const fail = (message: string): void => {
        setError(message);
        setShakes((count) => count + 1);
      };
      onComplete(next).then(
        (message) => {
          setBusy(false);
          setPin('');
          if (message === null) setError(null);
          else fail(message);
        },
        (failure: unknown) => {
          setBusy(false);
          setPin('');
          fail(String(failure));
        },
      );
    }
  };

  return (
    <div className="flex flex-col items-center gap-5 pt-2">
      <h2 className="text-center font-display text-xl font-bold tracking-tight text-ivory-50">
        {title}
      </h2>
      <div
        key={shakes}
        aria-label={`${String(pin.length)} de ${String(PIN_LENGTH)} dígitos`}
        className={`flex gap-4 ${shakes > 0 ? 'animate-shake' : ''}`}
        role="img"
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span
            key={index}
            className={`h-4 w-4 rounded-full border-2 transition-all duration-200 ease-out ${
              index < pin.length
                ? 'scale-110 border-chip-300 bg-chip-500 shadow-[0_0_12px_rgb(224_30_47/0.7)]'
                : error === null
                  ? 'border-ink-400'
                  : 'border-chip-400'
            }`}
          />
        ))}
      </div>
      <ErrorText message={busy ? null : error} />
      <div className="grid w-full max-w-[19rem] grid-cols-3 gap-3">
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
              className={`flex h-[4.75rem] w-[4.75rem] items-center justify-center justify-self-center rounded-full transition-transform duration-100 ease-out active:scale-90 disabled:opacity-50 ${
                key === 'borrar'
                  ? 'text-ivory-300'
                  : 'border border-white/[0.07] bg-gradient-to-b from-ink-800 to-ink-900 font-display text-3xl font-bold text-ivory-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] active:border-chip-500/60 active:from-chip-700 active:to-chip-900'
              }`}
            >
              {key === 'borrar' ? <span className="text-sm font-bold">Borrar</span> : key}
            </button>
          ),
        )}
      </div>
      {busy ? (
        <p role="status" className="text-sm font-semibold text-ivory-300">
          Revisando…
        </p>
      ) : null}
    </div>
  );
}
