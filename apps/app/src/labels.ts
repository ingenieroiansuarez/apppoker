import type { SessionTransaction, SessionType } from '@poker/application';
import {
  transactionStatus,
  type PaymentMethod,
  type SessionStatus,
  type TransactionKind,
} from '@poker/core';

/** Textos cortos para la mesa. */

export const KIND_LABEL: Record<TransactionKind, string> = {
  buy_in: 'Entrada',
  rebuy: 'Recarga',
  add_on: 'Add-on',
};

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  bank: 'Banco',
};

export const METHODS: readonly PaymentMethod[] = ['cash', 'nequi', 'daviplata', 'bank'];

export const SESSION_TYPE_LABEL: Record<SessionType, string> = {
  cash_game: 'Mesa libre',
  tournament_freezeout: 'Torneo',
  tournament_rebuy: 'Torneo con recompra',
  tournament_rebuy_addon: 'Torneo con recompra y add-on',
};

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = {
  open: 'Abierta',
  settling: 'Cerrando',
  closed: 'Cerrada',
};

/** Lo que le falta a un movimiento, en palabras del banquero. */
export function transactionStep(transaction: SessionTransaction): string {
  switch (transactionStatus(transaction)) {
    case 'pending':
      return transaction.photoSha256 === null ? 'Falta la foto' : 'Falta el PIN del jugador';
    case 'ready':
      return 'Lista para autorizar';
    case 'authorized':
      return 'Autorizada';
    case 'rejected':
      return 'Rechazada';
    case 'voided':
      return 'Anulada';
  }
}

const DATE = new Intl.DateTimeFormat('es-CO', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Bogota',
});

/** Fecha y hora en Colombia, por ejemplo "jue, 17 dic, 7:30 p. m.". */
export const formatWhen = (epochMs: number): string => DATE.format(epochMs);

const TIME = new Intl.DateTimeFormat('es-CO', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Bogota',
});

/** Solo la hora en Colombia, para los movimientos de la noche: "9:15 p. m.". */
export const formatTime = (epochMs: number): string => TIME.format(epochMs);

/** Cierra una frase con punto sin duplicarlo ("9:15 p. m." no queda "p. m.."). */
export const sentence = (text: string): string => (text.endsWith('.') ? text : `${text}.`);
