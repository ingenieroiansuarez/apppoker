import { err, ok } from '@poker/core';
import { appError } from '../errors';
import type { BankAccounts, Settings } from '../model';
import { checkPin, isValidPinFormat } from '../pin';
import type { Dependencies } from '../ports';
import {
  audit,
  BANKER,
  inTransaction,
  nonNegativeInt,
  positivePesos,
  requiredText,
  type AppResult,
  type Tx,
} from './support';

export function getSettings(deps: Dependencies): Promise<Settings> {
  return deps.uow.run((repos) => repos.settings.get());
}

export interface SettingsInput {
  readonly houseName: string;
  readonly defaultHouseFee: number;
  readonly defaultChipValue: number;
  readonly accounts: BankAccounts;
}

const cleanAccount = (value: string | null): string | null => {
  const trimmed = value?.trim() ?? '';
  return trimmed.length === 0 ? null : trimmed;
};

export function updateSettings(
  deps: Dependencies,
  input: SettingsInput,
): Promise<AppResult<Settings>> {
  return inTransaction(deps, async (tx) => {
    const houseName = requiredText(input.houseName, 'houseName');
    if (!houseName.ok) return houseName;
    const fee = nonNegativeInt(input.defaultHouseFee, 'defaultHouseFee');
    if (!fee.ok) return fee;
    const chipValue = positivePesos(input.defaultChipValue, 'defaultChipValue');
    if (!chipValue.ok) return chipValue;

    const before = await tx.repos.settings.get();
    const after: Settings = {
      ...before,
      houseName: houseName.value,
      defaultHouseFee: fee.value,
      defaultChipValue: chipValue.value,
      accounts: {
        nequi: cleanAccount(input.accounts.nequi),
        daviplata: cleanAccount(input.accounts.daviplata),
        bank: cleanAccount(input.accounts.bank),
      },
    };
    await tx.repos.settings.save(after);
    await audit(tx, BANKER, 'settings.update', { type: 'settings', id: 'settings' }, before, after);
    return ok(after);
  });
}

/**
 * Crea o cambia el PIN del banquero. Si ya hay uno, exige el actual.
 * En la auditoría nunca se guarda el PIN ni su hash.
 */
export function setBankerPin(
  deps: Dependencies,
  input: { readonly newPin: string; readonly currentPin: string | null },
): Promise<AppResult<void>> {
  return inTransaction(deps, async (tx) => {
    if (!isValidPinFormat(input.newPin)) return err(appError('PIN_FORMAT'));
    const settings = await tx.repos.settings.get();
    if (settings.banker.pin !== null) {
      const check = await checkPin(settings.banker, input.currentPin ?? '', deps.pins, tx.now);
      if (!check.result.ok) {
        await tx.repos.settings.save({ ...settings, banker: check.lock });
        return check.result;
      }
    }
    const pin = await deps.pins.hash(input.newPin);
    await tx.repos.settings.save({
      ...settings,
      banker: { pin, failedAttempts: 0, lockedUntil: null },
    });
    await audit(tx, BANKER, 'banker.pin_set', { type: 'settings', id: 'settings' }, null, null);
    return ok(undefined);
  });
}

/** Verifica el PIN del banquero dentro de una transacción; el intento fallido cuenta para el bloqueo. */
export async function checkBankerPin(tx: Tx, pin: string): Promise<AppResult<void>> {
  const settings = await tx.repos.settings.get();
  const check = await checkPin(settings.banker, pin, tx.deps.pins, tx.now);
  await tx.repos.settings.save({ ...settings, banker: check.lock });
  return check.result;
}

/** Abre la app con el PIN del banquero. */
export function unlockApp(deps: Dependencies, pin: string): Promise<AppResult<void>> {
  return inTransaction(deps, (tx) => checkBankerPin(tx, pin));
}
