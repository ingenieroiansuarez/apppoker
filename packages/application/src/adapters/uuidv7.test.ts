import { describe, expect, it } from 'vitest';
import { FakeClock } from '../testing';
import { UUID_V7_PATTERN, UuidV7Generator } from './uuidv7';

const zeros = (length: number) => new Uint8Array(length);
const ones = (length: number) => new Uint8Array(length).fill(0xff);

describe('UuidV7Generator', () => {
  it('pone los milisegundos en los primeros 48 bits', () => {
    const ids = new UuidV7Generator(new FakeClock(0x0123_4567_89ab), zeros);
    expect(ids.next()).toBe('01234567-89ab-7000-8000-000000000000');
  });

  it('marca versión 7 y variante RFC aunque los bytes aleatorios sean todos 1', () => {
    const id = new UuidV7Generator(new FakeClock(1_765_000_000_000), ones).next();
    expect(id).toMatch(UUID_V7_PATTERN);
    expect(id.slice(14, 15)).toBe('7');
    expect(id.slice(19, 20)).toBe('b');
  });

  it('se ordena por fecha', () => {
    const clock = new FakeClock(1_765_000_000_000);
    const ids = new UuidV7Generator(clock, ones);
    const earlier = ids.next();
    clock.advance(1);
    const later = new UuidV7Generator(clock, zeros).next();
    expect(earlier < later).toBe(true);
  });

  it.each([-1, 2 ** 48, 1.5, Number.NaN])('rechaza la hora %s', (ms) => {
    const ids = new UuidV7Generator(new FakeClock(ms), zeros);
    expect(() => ids.next()).toThrow(RangeError);
  });
});
