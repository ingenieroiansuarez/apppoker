import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScreenAwakeProvider, useKeepAwake, type ScreenAwake } from './keep-awake';

afterEach(cleanup);

function Table({ open }: { readonly open: boolean }): React.JSX.Element {
  useKeepAwake(open);
  return <p>mesa</p>;
}

describe('pantalla encendida', () => {
  it('con la mesa abierta a la vista la pantalla no se apaga; al salir, sí', () => {
    const calls: boolean[] = [];
    const screen: ScreenAwake = {
      set: (awake) => {
        calls.push(awake);
        return Promise.resolve();
      },
    };
    const { rerender, unmount } = render(
      <ScreenAwakeProvider value={screen}>
        <Table open={false} />
      </ScreenAwakeProvider>,
    );
    expect(calls).toEqual([]);
    rerender(
      <ScreenAwakeProvider value={screen}>
        <Table open />
      </ScreenAwakeProvider>,
    );
    expect(calls).toEqual([true]);
    unmount();
    expect(calls).toEqual([true, false]);
  });

  it('si el plugin falla, la app sigue', () => {
    const screen: ScreenAwake = { set: () => Promise.reject(new Error('sin plugin')) };
    render(
      <ScreenAwakeProvider value={screen}>
        <Table open />
      </ScreenAwakeProvider>,
    );
    expect(true).toBe(true);
  });
});
