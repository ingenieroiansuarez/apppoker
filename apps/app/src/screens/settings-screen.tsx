import { getSettings, updateSettings, type Settings } from '@poker/application';
import { useEffect, useState } from 'react';
import { useBackups } from '../backups';
import { useDeps } from '../deps-context';
import { formatWhen, sentence } from '../labels';
import { messageFor } from '../messages';
import { RestoreBackup } from '../restore-backup';
import { Button, ErrorText, groupThousands, Notice, NumberField, Section, TextField } from '../ui';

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
  onRestored,
  onDiagnostics,
}: {
  readonly onDiagnostics: () => void;
  readonly onChangePin: () => void;
  readonly onLock: () => void;
  /** Se restauró un respaldo: la app se vuelve a abrir con el PIN del respaldo. */
  readonly onRestored: () => void;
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
    }).finally(() => {
      setBusy(false);
    });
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
      <BackupSection onRestored={onRestored} />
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
      <Section title="Este celular">
        <p className="mb-3 text-sm text-ink-300">
          Revisa que la base, la cámara y las alarmas funcionen antes de una noche.
        </p>
        <Button variant="secondary" icon="pulse" onClick={onDiagnostics}>
          Revisar el celular
        </Button>
      </Section>
    </div>
  );
}

/** Respaldo: guardar uno ahora, cuándo fue el último automático, y restaurar en un celular nuevo. */
function BackupSection({
  onRestored,
}: {
  readonly onRestored: () => void;
}): React.JSX.Element | null {
  const backups = useBackups();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (backups === null) return null;
  const last = backups.lastAutoSave();

  return (
    <Section title="Respaldo">
      <div className="flex flex-col gap-3">
        <Notice
          tone="warn"
          text={
            backups.lastError() === null
              ? null
              : `El último respaldo automático no se pudo guardar: ${backups.lastError() ?? ''}`
          }
        />
        <p className="text-sm text-ink-300">
          {last === null
            ? 'Los respaldos quedan en Documentos/CuentasPoker del celular. Guarda uno y mándalo por WhatsApp o pásalo al computador.'
            : `Respaldo automático en Documentos/CuentasPoker. El último: ${sentence(formatWhen(last))}`}
        </p>
        <Button
          icon="check"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            setNotice(null);
            backups
              .saveNow()
              .then(
                (where) => {
                  setNotice(`Respaldo guardado en ${where}.`);
                },
                (failure: unknown) => {
                  setError(
                    failure instanceof Error ? failure.message : 'No se pudo guardar el respaldo.',
                  );
                },
              )
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          Guardar un respaldo ahora
        </Button>
        <Notice text={notice} />
        <ErrorText message={error} />
        <RestoreBackup onRestored={onRestored} />
        <p className="text-xs text-ink-400">
          Restaurar solo funciona en una app sin jugadores ni mesas (un celular nuevo o la app
          reinstalada): nada se borra ni se mezcla.
        </p>
      </div>
    </Section>
  );
}
