import { formatPesos } from '@poker/core';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { tapsHeld } from './screen-change';
import { Icon, type IconName } from './brand';
import { haptic } from './haptics';
import { ease, spring } from './motion-tokens';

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

/**
 * Volver: un círculo con la flecha y a dónde se vuelve. Siempre arriba a la izquierda, nunca al final
 * de la pantalla, donde lo tapa la barra de abajo (pulido 17-dic-2026).
 */
export function BackButton({
  label,
  onBack,
}: {
  readonly label: string;
  readonly onBack: () => void;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={`← ${label}`}
      onClick={(event) => {
        if (tapsHeld()) {
          event.preventDefault();
          return;
        }
        onBack();
      }}
      className="group -ml-1 flex min-h-11 items-center gap-2 self-start pr-3 text-sm font-bold text-ivory-100"
    >
      <span className="grid size-9 place-items-center rounded-full bg-ink-800 ring-1 ring-white/10 transition-transform duration-150 ease-out group-active:scale-90">
        <Icon name="back" size={18} />
      </span>
      {label}
    </button>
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
      {onBack === undefined ? null : <BackButton label={backLabel ?? 'Volver'} onBack={onBack} />}
      <h2 className="font-display text-[1.75rem] leading-tight font-extrabold tracking-tight text-ivory-50">
        {title}
      </h2>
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
  solid = false,
}: {
  readonly text: string | null;
  readonly tone?: 'ok' | 'warn';
  /** Fondo opaco: el aviso flota sobre otras cosas y no se deben leer a través. */
  readonly solid?: boolean;
}): React.JSX.Element | null {
  if (text === null) return null;
  const tones = {
    ok: solid
      ? 'border border-felt-500/50 bg-felt-900 text-felt-300'
      : 'border border-felt-500/40 bg-felt-900/60 text-felt-300',
    warn: solid
      ? 'border border-chip-500/50 bg-[#2a050a] text-chip-300'
      : 'border border-chip-500/40 bg-chip-900/50 text-chip-300',
  };
  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold ${solid ? '' : 'animate-rise'} ${tones[tone]}`}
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
}): React.JSX.Element {
  useEffect(() => {
    if (text === null) return undefined;
    haptic(tone === 'ok' ? 'success' : 'warning');
    const timer = window.setTimeout(onDone, TOAST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text, tone, onDone]);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(7.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md justify-center px-4">
      <AnimatePresence>
        {text === null ? null : (
          <motion.button
            key={text}
            type="button"
            onClick={onDone}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 40) onDone();
            }}
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 12, opacity: 0, transition: { duration: 0.16, ease: ease.in } }}
            transition={spring.soft}
            className="pointer-events-auto w-full rounded-2xl text-left shadow-[0_16px_40px_-12px_rgb(0_0_0/0.95)]"
          >
            <Notice text={text} tone={tone} solid />
          </motion.button>
        )}
      </AnimatePresence>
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

/**
 * Un monto que cuenta hacia arriba (o abajo) cuando cambia. Mientras cuenta da un golpecito y se tiñe:
 * verde si sube, rojo si baja (una anulación). Cuanto más grande el cambio, un poco más dura.
 */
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
  const [trend, setTrend] = useState<'up' | 'down' | null>(null);
  const [pulse, setPulse] = useState(0);
  const from = useRef(value);
  useEffect(() => {
    if (reduce || from.current === value) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const delta = Math.abs(value - from.current);
    const duration = Math.min(0.9, Math.max(0.4, 0.25 + Math.log10(delta) / 10));
    setTrend(value > from.current ? 'up' : 'down');
    setPulse((count) => count + 1);
    const controls = animate(from.current, value, {
      duration,
      ease: ease.out,
      onUpdate: (latest) => {
        setShown(Math.round(latest));
      },
      onComplete: () => {
        setTrend(null);
      },
    });
    from.current = value;
    return () => {
      controls.stop();
    };
  }, [value, reduce]);
  const Moving = Tag === 'p' ? motion.p : motion.span;
  return (
    <Moving
      key={pulse}
      initial={{ scale: 1 }}
      animate={{ scale: pulse === 0 ? 1 : [1, 1.06, 1] }}
      transition={{ duration: 0.45, ease: ease.out }}
      className={`tabular inline-block origin-center transition-colors duration-500 ${trend === 'up' ? 'text-felt-300!' : trend === 'down' ? 'text-chip-300!' : ''} ${Tag === 'p' ? 'block' : ''} ${className}`}
    >
      {formatPesos(shown)}
    </Moving>
  );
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
    haptic('tap');
    setPin(next);
    setError(null);
    if (next.length === PIN_LENGTH) {
      setBusy(true);
      const fail = (message: string): void => {
        haptic('error');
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
        {Array.from({ length: PIN_LENGTH }, (_, index) => {
          const filled = index < pin.length;
          return (
            <span key={index} className="relative h-4 w-4">
              <span
                className={`absolute inset-0 rounded-full border-2 ${error === null ? 'border-ink-400' : 'border-chip-400'}`}
              />
              {/* Cada dígito cae como una ficha en su hueco. */}
              <AnimatePresence>
                {filled ? (
                  <motion.span
                    key="chip"
                    initial={{ y: -14, scale: 0.4, opacity: 0 }}
                    animate={{ y: 0, scale: 1.1, opacity: 1 }}
                    exit={{ scale: 0.2, opacity: 0, transition: { duration: 0.12 } }}
                    transition={spring.bouncy}
                    className="absolute inset-0 rounded-full border-2 border-chip-300 bg-chip-500 shadow-[0_0_12px_rgb(224_30_47/0.7)]"
                  />
                ) : null}
              </AnimatePresence>
            </span>
          );
        })}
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
