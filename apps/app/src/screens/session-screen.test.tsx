import { describe, expect, it } from 'vitest';
import { accountFor, chipsWorth, potTextClass, seatLabel, seatSize } from './session-screen';

describe('la mesa ovalada', () => {
  it('con muchos jugadores las fichas se achican y el nombre va en la lista', () => {
    expect(seatSize(8)).toEqual({ avatar: 44, showName: true });
    expect(seatSize(12)).toEqual({ avatar: 36, showName: true });
    expect(seatSize(20)).toEqual({ avatar: 30, showName: false });
  });

  it('en la mesa sencilla el número no se pierde al ponerle nombre', () => {
    expect(seatLabel('Jugador 4', 4, true)).toBe('4');
    expect(seatLabel('Pacho', 4, true)).toBe('4 · Pacho');
    expect(seatLabel('Ana', 1, false)).toBe('Ana');
  });

  it('el pozo achica la letra con montos largos', () => {
    expect(potTextClass(100_000)).toBe('text-4xl');
    expect(potTextClass(10_000_000)).toBe('text-3xl');
    expect(potTextClass(9_999_999_999)).toBe('text-2xl');
  });
});

describe('medios y fichas', () => {
  it('la cuenta del medio, si está en Ajustes; el efectivo no tiene', () => {
    const accounts = { nequi: '300 111', daviplata: null, bank: 'Banco 1' };
    expect(accountFor('nequi', accounts)).toBe('300 111');
    expect(accountFor('daviplata', accounts)).toBeNull();
    expect(accountFor('cash', accounts)).toBeNull();
    expect(accountFor('bank', null)).toBeNull();
  });

  it('las fichas en pesos, solo si da entero', () => {
    expect(chipsWorth(8_000, { amount: 100_000, chips: 10_000 })).toBe('Equivalen a $80.000.');
    expect(chipsWorth(1, { amount: 100_000, chips: 3 })).toBe('');
  });
});
