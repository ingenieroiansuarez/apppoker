import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdTaps, setTapGuardMs, useScreenChange } from './screen-change';
import {
  Button,
  groupThousands,
  NumberField,
  parseWholeNumber,
  Toast,
  wholeNumberProblem,
} from './ui';

afterEach(cleanup);

describe('números en los campos', () => {
  it('deja solo los dígitos de lo que se escribe', () => {
    expect(parseWholeNumber('100.000')).toBe(100_000);
    expect(parseWholeNumber('$ 1.250.000')).toBe(1_250_000);
    expect(parseWholeNumber('007')).toBe(7);
    expect(parseWholeNumber('0')).toBe(0);
  });

  it('vacío o sin dígitos es null; también lo que no cabe en un entero seguro', () => {
    expect(parseWholeNumber('')).toBeNull();
    expect(parseWholeNumber('abc')).toBeNull();
    expect(parseWholeNumber('99999999999999999999')).toBeNull();
  });

  it('agrupa con puntos de miles', () => {
    expect(groupThousands(100_000)).toBe('100.000');
    expect(groupThousands(10)).toBe('10');
  });

  it('la coma y el signo menos no se tragan: se avisa', () => {
    expect(wholeNumberProblem('3,5')).toMatch(/sin comas/);
    expect(wholeNumberProblem('-50')).toMatch(/negativo/);
    expect(wholeNumberProblem('100.000')).toBeNull();
    expect(wholeNumberProblem('$ 1.250.000')).toBeNull();
  });
});

function Field(): React.JSX.Element {
  const [value, setValue] = useState<number | null>(5);
  return (
    <>
      <NumberField label="Monto" value={value} onChange={setValue} />
      <p data-testid="value">{String(value)}</p>
    </>
  );
}

describe('NumberField', () => {
  it('con coma o signo deja el valor anterior y explica', () => {
    render(<Field />);
    const input = screen.getByLabelText('Monto');
    fireEvent.change(input, { target: { value: '12,5' } });
    expect(screen.getByTestId('value').textContent).toBe('5');
    expect(screen.getByText(/sin comas/)).toBeDefined();
    fireEvent.change(input, { target: { value: '125' } });
    expect(screen.getByTestId('value').textContent).toBe('125');
    expect(screen.queryByText(/sin comas/)).toBeNull();
  });
});

describe('doble toque al cambiar de panel', () => {
  it('justo después del cambio, el toque se ignora; pasado el instante, sirve', () => {
    let taps = 0;
    render(
      <Button
        onClick={() => {
          taps += 1;
        }}
      >
        Entrada
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Entrada' });
    setTapGuardMs(350);
    try {
      holdTaps();
      fireEvent.click(button);
      expect(taps).toBe(0);
      holdTaps(performance.now() - 400);
      fireEvent.click(button);
      expect(taps).toBe(1);
    } finally {
      setTapGuardMs(0);
    }
  });

  it('una pantalla nueva abre arriba', () => {
    function Panel({ name }: { readonly name: string }): React.JSX.Element {
      useScreenChange(name);
      return <p>{name}</p>;
    }
    const scroller = document.scrollingElement ?? document.documentElement;
    const { rerender } = render(<Panel name="mesa" />);
    scroller.scrollTop = 452;
    rerender(<Panel name="jugador" />);
    expect(scroller.scrollTop).toBe(0);
  });
});

describe('Toast', () => {
  it('flota, se va solo a los 6 segundos y se puede quitar tocándolo', () => {
    vi.useFakeTimers();
    try {
      let shown = true;
      const onDone = () => {
        shown = false;
      };
      const { rerender } = render(<Toast text="Listo." onDone={onDone} />);
      expect(screen.getByRole('status').textContent).toBe('Listo.');
      act(() => {
        vi.advanceTimersByTime(6_000);
      });
      expect(shown).toBe(false);
      shown = true;
      rerender(<Toast text="Otro." onDone={onDone} />);
      fireEvent.click(screen.getByRole('button', { name: 'Otro.' }));
      expect(shown).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('foco al cambiar de pantalla', () => {
  it('el título de la pantalla nueva recibe el foco, no la primera vez', () => {
    function Panel({ name }: { readonly name: string }): React.JSX.Element {
      useScreenChange(name);
      return (
        <main>
          <h2>{name}</h2>
        </main>
      );
    }
    const { rerender } = render(<Panel name="Mesa" />);
    expect(document.activeElement?.tagName).not.toBe('H2');
    rerender(<Panel name="Ana" />);
    expect(document.activeElement?.textContent).toBe('Ana');
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });
});
