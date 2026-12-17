import type { AppError } from '@poker/application';
import { formatPesos } from '@poker/core';

/**
 * Los errores del negocio, en español de Colombia, para mostrarle al banquero. El `Record` cubre todos
 * los códigos: si `core` o `application` agregan uno, esto no compila hasta traducirlo.
 */
const MESSAGES: Record<AppError['code'], string> = {
  // Liquidación
  NO_PLAYERS: 'La mesa no tiene jugadores.',
  DUPLICATE_PLAYER: 'Ese jugador está repetido.',
  UNKNOWN_PLAYER: 'Ese jugador no está en la mesa.',
  INVALID_AMOUNT: 'El monto no es válido: debe ser un número entero de pesos.',
  MISSING_FINAL_CHIPS: 'Faltan las fichas finales de algún jugador.',
  ZERO_FINAL_CHIPS: 'Nadie tiene fichas: revisa las fichas finales.',
  PAYOUT_PERCENTAGES_NOT_100: 'Los porcentajes de premios deben sumar 100 %.',
  TOO_MANY_PAID_PLACES: 'Hay más puestos pagados que jugadores.',
  PLACE_DUPLICATED: 'Hay un puesto repetido.',
  PLACE_MISSING: 'Falta el puesto de algún jugador.',
  PLACE_OUT_OF_RANGE: 'Hay un puesto fuera de rango.',
  EXPENSE_WITHOUT_SHARERS: 'El gasto no tiene entre quiénes repartirse.',
  // Movimientos
  TRANSACTION_NOT_PENDING: 'Ese movimiento ya se resolvió.',
  TRANSACTION_ALREADY_CONFIRMED: 'El jugador ya confirmó ese movimiento.',
  TRANSACTION_MISSING_PHOTO: 'Falta la foto del comprobante.',
  TRANSACTION_NOT_CONFIRMED: 'Falta que el jugador confirme con su PIN.',
  TRANSACTION_NOT_AUTHORIZED: 'Solo se puede anular un movimiento autorizado.',
  REASON_REQUIRED: 'Escribe el motivo.',
  // Partida
  SESSION_NOT_OPEN: 'La mesa ya no está abierta.',
  SESSION_NOT_SETTLING: 'La mesa no está en cierre.',
  SESSION_HAS_PENDING_TRANSACTIONS:
    'Hay movimientos sin resolver: autorízalos, recházalos o anúlalos antes de cerrar.',
  // Reloj
  CLOCK_NOT_STARTED: 'El reloj no ha arrancado.',
  CLOCK_ALREADY_STARTED: 'El reloj ya arrancó.',
  CLOCK_NOT_RUNNING: 'El reloj no está corriendo.',
  CLOCK_NOT_PAUSED: 'El reloj no está en pausa.',
  INVALID_BLIND_STRUCTURE: 'La estructura de ciegas no es válida.',
  // Casos de uso
  NOT_FOUND: 'No se encontró. Puede que ya no exista.',
  INVALID_INPUT: 'Revisa los datos: hay uno que no es válido.',
  PIN_REQUIRED: 'Primero hay que crear el PIN.',
  PIN_INVALID: 'PIN incorrecto.',
  PIN_LOCKED: 'Demasiados intentos. Espera un momento.',
  PIN_FORMAT: 'El PIN debe tener 4 dígitos.',
  PLAYER_INACTIVE: 'Ese jugador está desactivado.',
  PLAYER_NOT_IN_SESSION: 'Ese jugador no está en la mesa.',
  PLAYER_ALREADY_IN_SESSION: 'Ese jugador ya está en la mesa.',
  PLAYER_LEFT_SESSION: 'Ese jugador ya se fue de la mesa.',
  PLAYER_NOT_LEFT: 'Ese jugador sigue en la mesa.',
  PLAYER_BLOCKED:
    'Ese jugador tiene un movimiento sin resolver en otra mesa: resuélvelo allá primero.',
  PHOTO_ALREADY_USED: 'Esa foto ya es el comprobante de otro movimiento. Toma la foto correcta.',
  CHIPS_EXCEED_IN_PLAY: 'No hay tantas fichas en juego: revisa la cuenta.',
  VOID_LATER_PURCHASES_FIRST:
    'Primero anula las recargas y add-ons de ese jugador; después la entrada.',
  PURCHASE_NOT_AVAILABLE: 'Esa compra no está disponible.',
  PAYOUT_ALREADY_PAID: 'Ese pago ya se hizo.',
  HOUSE_PAYOUT_PENDING: 'Falta registrar el pago de la casa.',
  DEBT_ALREADY_SETTLED: 'Esa deuda ya está saldada.',
  DEBT_PAYMENT_EXCEEDS_BALANCE: 'El pago es mayor que lo que se debe.',
};

const FIELDS: Readonly<Record<string, string>> = {
  name: 'el nombre',
  houseName: 'el nombre de la casa',
  defaultHouseFee: 'la cuota de la casa',
  houseFee: 'la cuota de la casa',
  defaultChipValue: 'el valor de la ficha',
  amount: 'el monto',
  chips: 'las fichas',
  playerIds: 'los jugadores',
  photoSha256: 'la foto',
  finalChips: 'las fichas finales',
  warningSeconds: 'los minutos del aviso (de 0 a 10)',
};

/** Un mensaje corto y claro para un error del negocio. */
export function messageFor(error: AppError): string {
  const details = error.details ?? {};
  if (error.code === 'PIN_INVALID') {
    const lockedUntil = details['lockedUntil'];
    return typeof lockedUntil === 'number'
      ? 'PIN incorrecto. Por seguridad, espera un momento antes de intentar otra vez.'
      : MESSAGES.PIN_INVALID;
  }
  if (error.code === 'PIN_LOCKED') {
    const until = details['until'];
    if (typeof until === 'number') {
      return `Demasiados intentos. Intenta de nuevo después de las ${TIME.format(until)}.`;
    }
    return MESSAGES.PIN_LOCKED;
  }
  if (error.code === 'INVALID_INPUT') {
    const field = details['field'];
    if (field === 'playerCount') return 'La mesa sencilla es de 1 a 20 jugadores.';
    const label = typeof field === 'string' ? (FIELDS[field.split('.')[0] ?? field] ?? null) : null;
    return label === null ? MESSAGES.INVALID_INPUT : `Revisa ${label}.`;
  }
  if (error.code === 'PURCHASE_NOT_AVAILABLE') {
    const reason = details['reason'];
    if (reason === 'already_bought_in') return 'Ese jugador ya tiene su entrada.';
    if (reason === 'no_buy_in') return 'Primero va la entrada; después las recargas.';
    return 'Esta mesa no permite esa compra.';
  }
  if (error.code === 'DEBT_PAYMENT_EXCEEDS_BALANCE') {
    const balance = details['balance'];
    return typeof balance === 'number'
      ? `El pago es mayor que lo que se debe (${formatPesos(Math.abs(balance))}).`
      : MESSAGES.DEBT_PAYMENT_EXCEEDS_BALANCE;
  }
  if (error.code === 'INVALID_BLIND_STRUCTURE') {
    const index = details['index'];
    if (details['reason'] === 'no_levels') return 'Pon al menos un nivel de juego.';
    if (typeof index === 'number') {
      return `Revisa la fila ${String(index + 1)}: la ciega grande no puede ser menor que la pequeña y los minutos deben ser más de 0.`;
    }
    return MESSAGES.INVALID_BLIND_STRUCTURE;
  }
  if (error.code === 'CHIPS_EXCEED_IN_PLAY') {
    const max = details['max'];
    return typeof max === 'number'
      ? `No hay tantas fichas en juego: como mucho ${CHIPS.format(max)}.`
      : MESSAGES.CHIPS_EXCEED_IN_PLAY;
  }
  return MESSAGES[error.code];
}

const CHIPS = new Intl.NumberFormat('es-CO');

const TIME = new Intl.DateTimeFormat('es-CO', {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'America/Bogota',
});
