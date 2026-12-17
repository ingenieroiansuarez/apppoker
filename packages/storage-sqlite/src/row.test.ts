import { describe, expect, it } from 'vitest';
import { bool, int, intOrNull, json, oneOf, text, textOrNull } from './row';

const row = { s: 'hola', n: 7, f: 1.5, z: null, j: '{"a":1}' };

describe('lectura estricta de columnas', () => {
  it('lee cada tipo', () => {
    expect(text(row, 's')).toBe('hola');
    expect(textOrNull(row, 'z')).toBeNull();
    expect(int(row, 'n')).toBe(7);
    expect(intOrNull(row, 'z')).toBeNull();
    expect(intOrNull(row, 'n')).toBe(7);
    expect(bool({ b: 1 }, 'b')).toBe(true);
    expect(bool({ b: 0 }, 'b')).toBe(false);
    expect(oneOf(row, 's', ['hola', 'chao'])).toBe('hola');
    expect(json(row, 'j')).toEqual({ a: 1 });
  });

  it('un tipo inesperado es un dato dañado y lanza', () => {
    expect(() => text(row, 'n')).toThrow('n debía ser texto');
    expect(() => int(row, 's')).toThrow('s debía ser entero');
    expect(() => int(row, 'f')).toThrow('f debía ser entero');
    expect(() => int(row, 'z')).toThrow('z debía ser entero');
    expect(() => oneOf(row, 's', ['chao'])).toThrow('s tiene un valor desconocido: hola');
  });

  it('una columna que no está en la fila lanza', () => {
    expect(() => text(row, 'otra')).toThrow('Falta la columna otra');
  });
});
