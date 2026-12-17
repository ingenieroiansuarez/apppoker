import { getSettings, updateSettings, type Settings } from '@poker/application';
import { useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import { Button, ErrorText, groupThousands, NumberField, Section, TextField } from '../ui';

interface Form {
  readonly houseName: string;
  readonly defaultHouseFee: number | null;
  readonly defaultChipValue: number | null;
  readonly nequi: string;
  readonly daviplata: string;
  readonly bank: string;
}

const toForm = (settings: Settings): Form => ({
  houseName: settings.houseName,
  defaultHouseFee: settings.defaultHouseFee,
  defaultChipValue: settings.defaultChipValue,
  nequi: settings.accounts.nequi ?? '',
  daviplata: settings.accounts.daviplata ?? '',
  bank: settings.accounts.bank ?? '',
});

/** Cuántas fichas da $100.000 con este valor de ficha, para que el banquero lo vea claro. */
function chipsHint(chipValue: number | null): string {
  if (chipValue === null || chipValue <= 0) return 'Cuántos pesos vale una ficha.';
  if (100_000 % chipValue !== 0) return `Una ficha vale $${groupThousands(chipValue)}.`;
  return `$100.000 son ${groupThousands(100_000 / chipValue)} fichas.`;
}

export function SettingsScreen({
  onChangePin,
  onLock,
}: {
  readonly onChangePin: () => void;
  readonly onLock: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getSettings(deps).then((settings) => {
      if (active) setForm(toForm(settings));
    });
    return () => {
      active = false;
    };
  }, [deps]);

  if (form === null) {
    return (
      <p role="status" className="text-ink-300">
        Cargando…
      </p>
    );
  }

  const edit = (patch: Partial<Form>): void => {
    setForm({ ...form, ...patch });
    setSaved(false);
  };

  const save = async (): Promise<void> => {
    if (form.defaultHouseFee === null || form.defaultChipValue === null) {
      setError('Escribe la cuota de la casa y el valor de la ficha.');
      return;
    }
    setBusy(true);
    const result = await updateSettings(deps, {
      houseName: form.houseName,
      defaultHouseFee: form.defaultHouseFee,
      defaultChipValue: form.defaultChipValue,
      accounts: { nequi: form.nequi, daviplata: form.daviplata, bank: form.bank },
    });
    setBusy(false);
    if (result.ok) {
      setForm(toForm(result.value));
      setError(null);
      setSaved(true);
    } else {
      setError(messageFor(result.error));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Section title="La casa">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextField
            label="Nombre de la casa"
            value={form.houseName}
            onChange={(houseName) => {
              edit({ houseName });
            }}
          />
          <NumberField
            label="Cuota de la casa por noche"
            value={form.defaultHouseFee}
            onChange={(defaultHouseFee) => {
              edit({ defaultHouseFee });
            }}
            hint="Se propone al crear cada mesa; ahí se puede cambiar."
          />
          <NumberField
            label="Valor de la ficha (mesa libre)"
            value={form.defaultChipValue}
            onChange={(defaultChipValue) => {
              edit({ defaultChipValue });
            }}
            hint={chipsHint(form.defaultChipValue)}
          />
          <h3 className="pt-2 font-display font-bold text-ivory-50">
            Cuentas donde se recibe la plata
          </h3>
          <TextField
            label="Nequi"
            inputMode="tel"
            value={form.nequi}
            onChange={(nequi) => {
              edit({ nequi });
            }}
          />
          <TextField
            label="Daviplata"
            inputMode="tel"
            value={form.daviplata}
            onChange={(daviplata) => {
              edit({ daviplata });
            }}
          />
          <TextField
            label="Cuenta de banco"
            value={form.bank}
            onChange={(bank) => {
              edit({ bank });
            }}
            hint="Banco, tipo y número. Se puede dejar vacía."
          />
          <ErrorText message={error} />
          {saved ? (
            <p role="status" className="animate-rise text-sm font-bold text-felt-300">
              Guardado.
            </p>
          ) : null}
          <Button type="submit" disabled={busy}>
            Guardar ajustes
          </Button>
        </form>
      </Section>
      <Section title="Seguridad">
        <div className="flex flex-col gap-3">
          <Button variant="secondary" icon="lock" onClick={onChangePin}>
            Cambiar PIN de banquero
          </Button>
          <Button variant="secondary" icon="exit" onClick={onLock}>
            Bloquear la app
          </Button>
        </div>
      </Section>
    </div>
  );
}
