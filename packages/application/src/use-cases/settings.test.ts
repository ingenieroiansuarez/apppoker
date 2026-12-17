import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../model';
import { createTestDependencies, expectErr, unwrap } from '../testing';
import { getSettings, setBankerPin, unlockApp, updateSettings } from './settings';

const input = {
  houseName: '  Donde Pacho ',
  defaultHouseFee: 50_000,
  defaultChipValue: 20,
  accounts: { nequi: ' 300 000 0000 ', daviplata: '  ', bank: null },
};

describe('ajustes', () => {
  it('sin ajustes guardados devuelve los de fábrica', async () => {
    expect(await getSettings(createTestDependencies())).toEqual(DEFAULT_SETTINGS);
  });

  it('guarda los ajustes limpios y los audita', async () => {
    const deps = createTestDependencies();
    const saved = unwrap(await updateSettings(deps, input));
    expect(saved).toMatchObject({
      houseName: 'Donde Pacho',
      defaultHouseFee: 50_000,
      defaultChipValue: 20,
      accounts: { nequi: '300 000 0000', daviplata: null, bank: null },
    });
    expect(await getSettings(deps)).toEqual(saved);
    const [entry] = await deps.uow.run((repos) => repos.audit.list());
    expect(entry).toMatchObject({
      action: 'settings.update',
      before: DEFAULT_SETTINGS,
      after: saved,
    });
  });

  it.each([
    [{ houseName: ' ' }, 'houseName'],
    [{ defaultHouseFee: -1 }, 'defaultHouseFee'],
    [{ defaultHouseFee: 0.5 }, 'defaultHouseFee'],
    [{ defaultChipValue: 0 }, 'defaultChipValue'],
  ])('rechaza %o', async (change, field) => {
    const deps = createTestDependencies();
    const error = expectErr(await updateSettings(deps, { ...input, ...change }), 'INVALID_INPUT');
    expect(error.details).toEqual({ field });
    expect(await getSettings(deps)).toEqual(DEFAULT_SETTINGS);
  });

  it('la cuota de la casa puede ser cero', async () => {
    const deps = createTestDependencies();
    expect(
      unwrap(await updateSettings(deps, { ...input, defaultHouseFee: 0 })).defaultHouseFee,
    ).toBe(0);
  });
});

describe('PIN del banquero', () => {
  it('sin PIN la app pide crearlo', async () => {
    expectErr(await unlockApp(createTestDependencies(), '1234'), 'PIN_REQUIRED');
  });

  it('se crea, abre la app y no queda en la auditoría', async () => {
    const deps = createTestDependencies();
    unwrap(await setBankerPin(deps, { newPin: '2468', currentPin: null }));
    expect((await unlockApp(deps, '2468')).ok).toBe(true);
    const audit = await deps.uow.run((repos) => repos.audit.list());
    expect(audit.map((e) => e.action)).toEqual(['banker.pin_set']);
    expect(JSON.stringify(audit)).not.toContain('2468');
  });

  it('rechaza un PIN nuevo que no sea de 4 dígitos', async () => {
    expectErr(
      await setBankerPin(createTestDependencies(), { newPin: '12', currentPin: null }),
      'PIN_FORMAT',
    );
  });

  it('para cambiarlo exige el PIN actual y cuenta el fallo', async () => {
    const deps = createTestDependencies();
    unwrap(await setBankerPin(deps, { newPin: '2468', currentPin: null }));
    expectErr(await setBankerPin(deps, { newPin: '1357', currentPin: null }), 'PIN_INVALID');
    expectErr(await setBankerPin(deps, { newPin: '1357', currentPin: '0000' }), 'PIN_INVALID');
    expect((await getSettings(deps)).banker.failedAttempts).toBe(2);

    unwrap(await setBankerPin(deps, { newPin: '1357', currentPin: '2468' }));
    expect((await getSettings(deps)).banker.failedAttempts).toBe(0);
    expectErr(await unlockApp(deps, '2468'), 'PIN_INVALID');
    expect((await unlockApp(deps, '1357')).ok).toBe(true);
  });

  it('los fallos al abrir se guardan y bloquean al quinto', async () => {
    const deps = createTestDependencies();
    unwrap(await setBankerPin(deps, { newPin: '2468', currentPin: null }));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expectErr(await unlockApp(deps, '0000'), 'PIN_INVALID');
    }
    expectErr(await unlockApp(deps, '2468'), 'PIN_LOCKED');
    deps.clock.advance(30_000);
    expect((await unlockApp(deps, '2468')).ok).toBe(true);
  });
});
