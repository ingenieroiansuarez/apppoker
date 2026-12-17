import { useEffect, useRef, useState } from 'react';

/**
 * La marca: una ficha roja con incrustaciones marfil y el signo $ en el centro. Es el logo, el ícono
 * del APK, la animación de entrada y la forma de los avatares.
 */
export function ChipMark({
  size = 48,
  className = '',
  title,
}: {
  readonly size?: number;
  readonly className?: string;
  readonly title?: string;
}): React.JSX.Element {
  const inserts = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg
      viewBox="-100 -100 200 200"
      width={size}
      height={size}
      className={className}
      role={title === undefined ? 'presentation' : 'img'}
      aria-label={title}
    >
      <defs>
        <radialGradient id="chip-face" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#ff4d5b" />
          <stop offset="55%" stopColor="#e01e2f" />
          <stop offset="100%" stopColor="#8c0d19" />
        </radialGradient>
      </defs>
      <circle r="98" fill="url(#chip-face)" />
      {inserts.map((angle) => (
        <rect
          key={angle}
          x="-11"
          y="-98"
          width="22"
          height="26"
          rx="4"
          fill="#f3ebdd"
          transform={`rotate(${String(angle)})`}
        />
      ))}
      <circle r="64" fill="#b81322" />
      <circle r="56" fill="none" stroke="#f3ebdd" strokeWidth="3" strokeDasharray="9 7" />
      <text
        y="24"
        textAnchor="middle"
        fontFamily="'Bricolage Grotesque Variable', sans-serif"
        fontWeight="800"
        fontSize="72"
        fill="#f3ebdd"
      >
        $
      </text>
    </svg>
  );
}

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Cuánto dura la entrada completa. */
export const SPLASH_MS = 1900;
/** Después de la primera vez, la entrada es corta: no demora la app (revisión de QA, punto 25). */
export const SHORT_SPLASH_MS = 700;

/**
 * La animación al abrir: la ficha cae girando sobre el paño, se asienta con un rebote y "acuña" el
 * nombre de la app. Dura menos de 2 s, se salta con un toque y con movimiento reducido es un fundido.
 */
const SPLASH_SEEN_KEY = 'entrada.vista';

/** ¿Ya se vio la entrada completa en este celular? La marca queda para la próxima vez. */
export function splashSeenBefore(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): boolean {
  try {
    const seen = storage.getItem(SPLASH_SEEN_KEY) === '1';
    storage.setItem(SPLASH_SEEN_KEY, '1');
    return seen;
  } catch {
    return false;
  }
}

export function Splash({
  onDone,
  short = false,
}: {
  readonly onDone: () => void;
  readonly short?: boolean;
}): React.JSX.Element {
  const [leaving, setLeaving] = useState(false);
  // El último onDone, sin reiniciar los tiempos cada vez que la app se vuelve a pintar.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const total = prefersReducedMotion() ? 500 : short ? SHORT_SPLASH_MS : SPLASH_MS;
    const leave = window.setTimeout(() => {
      setLeaving(true);
    }, total - 350);
    const finish = window.setTimeout(() => {
      done.current();
    }, total);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(finish);
    };
  }, [short]);

  return (
    <div
      role="presentation"
      onClick={onDone}
      className={`splash fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-ink-950 transition-opacity duration-300 ${leaving ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="splash-felt absolute top-1/2 left-1/2 h-[46vh] w-[86vw] -translate-x-1/2 -translate-y-1/2 rounded-[50%] felt" />
      <div className="splash-chip relative">
        <ChipMark size={132} title="Cuentas Póker" />
      </div>
      <div className="splash-shadow h-3 w-24 rounded-[50%] bg-black/60 blur-md" />
      <p className="splash-title relative mt-6 font-display text-4xl font-extrabold tracking-tight text-ivory-50">
        Cuentas <span className="text-chip-400">Póker</span>
      </p>
      <p className="splash-tagline relative mt-2 text-sm text-ivory-300">
        La plata de la noche, clara para todos.
      </p>
    </div>
  );
}

export type IconName =
  | 'table'
  | 'players'
  | 'settings'
  | 'pulse'
  | 'back'
  | 'plus'
  | 'camera'
  | 'image'
  | 'lock'
  | 'check'
  | 'x'
  | 'chevron'
  | 'exit'
  | 'cash'
  | 'phone'
  | 'bank'
  | 'play'
  | 'pause'
  | 'next'
  | 'prev'
  | 'bell';

const ICONS: Record<IconName, React.JSX.Element> = {
  table: (
    <>
      <ellipse cx="12" cy="12" rx="9" ry="6" />
      <ellipse cx="12" cy="12" rx="5" ry="2.8" />
    </>
  ),
  players: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M16.5 13.6c2.3.2 4 1.6 4.5 4.4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    </>
  ),
  pulse: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />,
  back: <path d="M15 5l-7 7 7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  camera: (
    <>
      <path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z" />
      <circle cx="12" cy="13.2" r="3.6" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  exit: (
    <>
      <path d="M14 4h5v16h-5" />
      <path d="M10 8l-4 4 4 4M6 12h10" />
    </>
  ),
  cash: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.4" />
      <path d="M11 18.5h2" />
    </>
  ),
  bank: <path d="M3 9.5L12 4l9 5.5M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18" />,
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3.2" />,
  next: <path d="M6 6l7 6-7 6M17 6v12" />,
  prev: <path d="M18 6l-7 6 7 6M7 6v12" />,
  bell: <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />,
};

/** Íconos de trazo, hechos a mano para la app (sin librería). */
export function Icon({
  name,
  size = 22,
  className = '',
}: {
  readonly name: IconName;
  readonly size?: number;
  readonly className?: string;
}): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {ICONS[name]}
    </svg>
  );
}
