import { describe, expect, it } from 'vitest';
import { formatWhen, sentence } from './labels';

describe('frases con hora', () => {
  it('no duplica el punto de "a. m." o "p. m."', () => {
    const when = formatWhen(Date.UTC(2026, 11, 18, 2, 15));
    expect(when.endsWith('m.')).toBe(true);
    expect(sentence(when)).toBe(when);
    expect(sentence('Listo')).toBe('Listo.');
  });
});
