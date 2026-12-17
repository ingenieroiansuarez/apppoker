import { afterEach, describe, expect, it } from 'vitest';
import { haptic, setHaptics, type HapticKind } from './haptics';

afterEach(() => {
  setHaptics(null);
});

describe('haptic', () => {
  it('sin plugin no hace nada', () => {
    expect(() => {
      haptic('tap');
    }).not.toThrow();
  });

  it('vibra con el plugin y no más de una vez cada 50 ms', () => {
    const seen: HapticKind[] = [];
    setHaptics((kind) => seen.push(kind));
    haptic('tap', 1000);
    haptic('land', 1020);
    haptic('success', 1060);
    expect(seen).toEqual(['tap', 'success']);
  });

  it('un plugin que falla no rompe el toque', () => {
    setHaptics(() => {
      throw new Error('sin motor');
    });
    expect(() => {
      haptic('error', 5000);
    }).not.toThrow();
  });
});
