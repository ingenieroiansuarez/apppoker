import { describe, expect, it } from 'vitest';
import { compareText } from './compare';

describe('compareText', () => {
  it('ordena por código UTF-16 sin importar el idioma', () => {
    expect(['b', 'Z', 'a', 'ñ', 'b'].sort(compareText)).toEqual(['Z', 'a', 'b', 'b', 'ñ']);
    expect(compareText('x', 'x')).toBe(0);
  });
});
