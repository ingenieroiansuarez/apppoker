import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BACK_LEVEL, handleBack, useBackHandler } from './back-button';

afterEach(cleanup);

function Screen({
  level,
  onBack,
}: {
  readonly level: number;
  readonly onBack: (() => void) | null;
}): React.JSX.Element {
  useBackHandler(level, onBack);
  return <p>pantalla</p>;
}

describe('Atrás de Android', () => {
  it('sin nadie que lo atienda, devuelve false (la app se minimiza)', () => {
    expect(handleBack()).toBe(false);
    render(<Screen level={BACK_LEVEL.tab} onBack={null} />);
    expect(handleBack()).toBe(false);
  });

  it('gana el nivel más hondo, aunque se haya montado antes', () => {
    const calls: string[] = [];
    render(
      <>
        <Screen level={BACK_LEVEL.flow} onBack={() => calls.push('flujo')} />
        <Screen level={BACK_LEVEL.app} onBack={() => calls.push('app')} />
      </>,
    );
    act(() => {
      expect(handleBack()).toBe(true);
    });
    expect(calls).toEqual(['flujo']);
  });

  it('al desmontarse la pantalla, deja de atender', () => {
    const calls: string[] = [];
    const { unmount } = render(<Screen level={BACK_LEVEL.tab} onBack={() => calls.push('x')} />);
    unmount();
    expect(handleBack()).toBe(false);
    expect(calls).toEqual([]);
  });
});
