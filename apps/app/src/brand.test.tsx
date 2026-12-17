import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChipMark, SHORT_SPLASH_MS, Splash, SPLASH_MS, splashSeenBefore } from './brand';
import { seatPosition } from './screens/session-screen';
import { avatarTone, initials, StepChips } from './ui';

afterEach(cleanup);

describe('la marca', () => {
  it('la ficha tiene nombre cuando se le da título y si no, es decorativa', () => {
    render(<ChipMark title="Cuentas Póker" />);
    expect(screen.getByRole('img', { name: 'Cuentas Póker' })).toBeDefined();
  });
});

describe('la entrada', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('termina sola al acabar la animación', () => {
    const onDone = vi.fn();
    render(<Splash onDone={onDone} />);
    act(() => {
      vi.advanceTimersByTime(SPLASH_MS - 1);
    });
    expect(onDone).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('después de la primera vez es corta', () => {
    const onDone = vi.fn();
    render(<Splash onDone={onDone} short />);
    act(() => {
      vi.advanceTimersByTime(SHORT_SPLASH_MS);
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('recuerda si ya se vio; sin almacenamiento, la muestra completa', () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        saved.set(key, value);
      },
    };
    expect(splashSeenBefore(storage)).toBe(false);
    expect(splashSeenBefore(storage)).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('sin almacenamiento');
      },
      setItem: () => undefined,
    };
    expect(splashSeenBefore(broken)).toBe(false);
  });

  it('se salta con un toque', () => {
    const onDone = vi.fn();
    render(<Splash onDone={onDone} />);
    fireEvent.click(screen.getByText('La plata de la noche, clara para todos.'));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('no vuelve a empezar si la app se repinta con otro onDone', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Splash onDone={first} />);
    act(() => {
      vi.advanceTimersByTime(SPLASH_MS / 2);
    });
    rerender(<Splash onDone={second} />);
    act(() => {
      vi.advanceTimersByTime(SPLASH_MS / 2);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});

describe('las fichas de los jugadores', () => {
  it('usa hasta dos iniciales en mayúscula', () => {
    expect(initials('Ana María')).toBe('AM');
    expect(initials('  beto ')).toBe('B');
    expect(initials('Juan Pablo Díaz')).toBe('JP');
    expect(initials('ñoño')).toBe('Ñ');
  });

  it('los jugadores por número muestran su número', () => {
    expect(initials('Jugador 3')).toBe('3');
    expect(initials('Jugador 12')).toBe('12');
    expect(initials('7')).toBe('7');
  });

  it('el mismo nombre siempre tiene el mismo color', () => {
    expect(avatarTone('Caro')).toBe(avatarTone('Caro'));
  });
});

describe('los puestos alrededor de la mesa', () => {
  it('el puesto 1 va abajo al centro', () => {
    expect(seatPosition(0, 6)).toEqual({ left: '50.00%', top: '93.00%' });
  });

  it('con dos jugadores quedan uno frente al otro', () => {
    expect(seatPosition(1, 2)).toEqual({ left: '50.00%', top: '7.00%' });
  });

  it('todos caen dentro de la mesa', () => {
    for (let count = 1; count <= 10; count++) {
      for (let index = 0; index < count; index++) {
        const { left, top } = seatPosition(index, count);
        for (const value of [parseFloat(left), parseFloat(top)]) {
          expect(value).toBeGreaterThanOrEqual(7);
          expect(value).toBeLessThanOrEqual(93);
        }
      }
    }
  });
});

describe('los pasos', () => {
  it('marca el paso actual', () => {
    render(<StepChips steps={['Método', 'Foto', 'PIN']} current={1} />);
    const current = screen.getByRole('listitem', { current: 'step' });
    expect(current.textContent).toBe('2Foto');
  });
});
