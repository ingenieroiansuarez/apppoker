import { describe, expect, it } from 'vitest';
import { messageFor } from './messages';

describe('messageFor', () => {
  it('traduce un código simple', () => {
    expect(messageFor({ code: 'SESSION_HAS_PENDING_TRANSACTIONS' })).toMatch(/sin resolver/);
    expect(messageFor({ code: 'PIN_FORMAT' })).toBe('El PIN debe tener 4 dígitos.');
  });

  it('la mesa sencilla dice su rango de jugadores', () => {
    expect(messageFor({ code: 'INVALID_INPUT', details: { field: 'playerCount' } })).toBe(
      'La mesa sencilla es de 1 a 20 jugadores.',
    );
  });

  it('fichas de más dice el máximo en juego', () => {
    expect(messageFor({ code: 'CHIPS_EXCEED_IN_PLAY', details: { max: 15_000 } })).toMatch(
      /15.000/,
    );
    expect(messageFor({ code: 'CHIPS_EXCEED_IN_PLAY' })).toMatch(/revisa/);
  });

  it('PIN incorrecto, con o sin bloqueo', () => {
    expect(messageFor({ code: 'PIN_INVALID', details: { lockedUntil: null } })).toBe(
      'PIN incorrecto.',
    );
    expect(messageFor({ code: 'PIN_INVALID', details: { lockedUntil: 123 } })).toMatch(/espera/);
  });

  it('PIN bloqueado dice hasta qué hora de Bogotá', () => {
    // 01:00:30 UTC son las 8:00:30 p. m. en Bogotá.
    const until = Date.UTC(2026, 11, 17, 1, 0, 30);
    expect(messageFor({ code: 'PIN_LOCKED', details: { until } })).toMatch(/8:00:30/);
    expect(messageFor({ code: 'PIN_LOCKED' })).toMatch(/Espera/);
  });

  it('dato inválido nombra el campo si lo conoce', () => {
    expect(messageFor({ code: 'INVALID_INPUT', details: { field: 'buyIn.amount' } })).toBe(
      'Revisa los datos: hay uno que no es válido.',
    );
    expect(messageFor({ code: 'INVALID_INPUT', details: { field: 'amount' } })).toBe(
      'Revisa el monto.',
    );
    expect(messageFor({ code: 'INVALID_INPUT', details: { field: 'houseName' } })).toBe(
      'Revisa el nombre de la casa.',
    );
    expect(messageFor({ code: 'INVALID_INPUT' })).toMatch(/Revisa los datos/);
  });

  it('compras no disponibles, según el motivo', () => {
    expect(
      messageFor({ code: 'PURCHASE_NOT_AVAILABLE', details: { reason: 'already_bought_in' } }),
    ).toBe('Ese jugador ya tiene su entrada.');
    expect(
      messageFor({ code: 'PURCHASE_NOT_AVAILABLE', details: { reason: 'no_buy_in' } }),
    ).toMatch(/Primero va la entrada/);
    expect(messageFor({ code: 'PURCHASE_NOT_AVAILABLE' })).toMatch(/no permite/);
  });

  it('pago de deuda mayor que el saldo, con el saldo', () => {
    expect(
      messageFor({ code: 'DEBT_PAYMENT_EXCEEDS_BALANCE', details: { balance: -50_000 } }),
    ).toBe('El pago es mayor que lo que se debe ($50.000).');
    expect(messageFor({ code: 'DEBT_PAYMENT_EXCEEDS_BALANCE' })).toMatch(/mayor/);
  });
});
