import { describe, expect, it } from 'vitest';
import { canonicalize, type CanonicalValue } from './canonical-json';
import { isSha256Hex, sha256HexOfBytes, sha256HexOfText } from './hash';

describe('canonicalize', () => {
  it('ordena claves, sin espacios, en todos los niveles', () => {
    expect(canonicalize({ b: 1, a: { d: [3, { z: null, y: true }], c: 'x' } })).toBe(
      '{"a":{"c":"x","d":[3,{"y":true,"z":null}]},"b":1}',
    );
  });

  it('escapa textos como JSON y ordena por código UTF-16', () => {
    expect(canonicalize({ ñ: 'a"b', Z: 'é', a: '\n' })).toBe('{"Z":"é","a":"\\n","ñ":"a\\"b"}');
  });

  it.each([
    ['decimal', 1.5],
    ['NaN', Number.NaN],
    ['infinito', Number.POSITIVE_INFINITY],
    ['entero inseguro', Number.MAX_SAFE_INTEGER + 1],
    ['-0', -0],
  ])('rechaza el número %s', (_label, value) => {
    expect(() => canonicalize({ x: value })).toThrow(/\$\.x: solo se permiten enteros/);
  });

  it.each([
    ['undefined', undefined],
    ['una fecha', new Date(0)],
    ['una función', () => 1],
    ['un Map', new Map()],
  ])('rechaza %s', (_label, value) => {
    expect(() => canonicalize({ x: value } as unknown as CanonicalValue)).toThrow(TypeError);
  });

  it('indica la ruta del valor inválido dentro de arreglos', () => {
    expect(() => canonicalize([1, [2, 0.5]])).toThrow(/\$\[1\]\[1\]/);
  });
});

describe('sha256', () => {
  it('vector oficial: "abc"', () => {
    expect(sha256HexOfText('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('bytes y texto coinciden para el mismo contenido', () => {
    expect(sha256HexOfBytes(Uint8Array.from([0x61, 0x62, 0x63]))).toBe(sha256HexOfText('abc'));
  });

  it('isSha256Hex', () => {
    expect(isSha256Hex(sha256HexOfText(''))).toBe(true);
    expect(isSha256Hex('ABC')).toBe(false);
  });
});
