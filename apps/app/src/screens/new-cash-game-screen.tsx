import { createCashGame, getSettings, listPlayers, type Player } from '@poker/application';
import { formatPesos } from '@poker/core';
import { useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import { Button, ChipAvatar, ErrorText, groupThousands, NumberField, Section } from '../ui';
import { sortPlayers } from './players-screen';

/** Fichas que da un monto con el valor de ficha, o `null` si no da un número entero. */
export function chipsFor(amount: number | null, chipValue: number | null): number | null {
  if (amount === null || chipValue === null || amount <= 0 || chipValue <= 0) return null;
  return amount % chipValue === 0 ? amount / chipValue : null;
}

interface Form {
  readonly houseFee: number | null;
  readonly chipValue: number | null;
  readonly buyIn: number | null;
  readonly allowRebuy: boolean;
  readonly rebuy: number | null;
  /** En el orden en que se tocaron: ese es el orden de asiento (desempate, docs/03). */
  readonly seats: readonly string[];
}

/** Crea una mesa libre: cuota, entrada, recarga y los jugadores de la noche en orden de asiento. */
export function NewCashGameScreen({
  onCreated,
  onCancel,
}: {
  readonly onCreated: (sessionId: string) => void;
  readonly onCancel: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([getSettings(deps), listPlayers(deps)]).then(([settings, all]) => {
      if (!active) return;
      setPlayers(sortPlayers(all.filter((p) => p.active)));
      setForm({
        houseFee: settings.defaultHouseFee,
        chipValue: settings.defaultChipValue,
        buyIn: 100_000,
        allowRebuy: true,
        rebuy: 100_000,
        seats: [],
      });
    });
    return () => {
      active = false;
    };
  }, [deps]);

  if (players === null || form === null) {
    return (
      <p role="status" className="text-ink-300">
        Cargando…
      </p>
    );
  }

  const edit = (patch: Partial<Form>): void => {
    setForm({ ...form, ...patch });
    setError(null);
  };

  const toggleSeat = (playerId: string): void => {
    edit({
      seats: form.seats.includes(playerId)
        ? form.seats.filter((id) => id !== playerId)
        : [...form.seats, playerId],
    });
  };

  const buyInChips = chipsFor(form.buyIn, form.chipValue);
  const rebuyChips = chipsFor(form.rebuy, form.chipValue);

  const submit = async (): Promise<void> => {
    if (form.houseFee === null) {
      setError('Escribe la cuota de la casa (puede ser 0).');
      return;
    }
    if (form.buyIn === null || buyInChips === null) {
      setError('La entrada debe dar fichas enteras con ese valor de ficha.');
      return;
    }
    if (form.allowRebuy && (form.rebuy === null || rebuyChips === null)) {
      setError('La recarga debe dar fichas enteras con ese valor de ficha.');
      return;
    }
    if (form.seats.length === 0) {
      setError('Escoge los jugadores de la mesa.');
      return;
    }
    setBusy(true);
    const result = await createCashGame(deps, {
      houseFee: form.houseFee,
      buyIn: { amount: form.buyIn, chips: buyInChips },
      rebuy:
        form.allowRebuy && form.rebuy !== null && rebuyChips !== null
          ? { amount: form.rebuy, chips: rebuyChips }
          : null,
      playerIds: form.seats,
    });
    setBusy(false);
    if (result.ok) onCreated(result.value.id);
    else setError(messageFor(result.error));
  };

  const chipsHint = (chips: number | null): string =>
    chips === null ? 'No da fichas enteras.' : `Son ${groupThousands(chips)} fichas.`;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Section title="Mesa libre nueva">
        <div className="flex flex-col gap-4">
          <NumberField
            label="Cuota de la casa"
            value={form.houseFee}
            onChange={(houseFee) => {
              edit({ houseFee });
            }}
          />
          <NumberField
            label="Valor de la ficha"
            value={form.chipValue}
            onChange={(chipValue) => {
              edit({ chipValue });
            }}
          />
          <NumberField
            label="Entrada"
            value={form.buyIn}
            onChange={(buyIn) => {
              edit({ buyIn });
            }}
            hint={chipsHint(buyInChips)}
          />
          <label className="flex min-h-13 items-center gap-3 rounded-2xl border border-white/10 bg-ink-950/60 px-4 font-semibold text-ivory-100">
            <input
              type="checkbox"
              className="h-6 w-6 accent-felt-500"
              checked={form.allowRebuy}
              onChange={(event) => {
                edit({ allowRebuy: event.target.checked });
              }}
            />
            Se permite recargar
          </label>
          {form.allowRebuy ? (
            <NumberField
              label="Recarga"
              value={form.rebuy}
              onChange={(rebuy) => {
                edit({ rebuy });
              }}
              hint={chipsHint(rebuyChips)}
            />
          ) : null}
        </div>
      </Section>

      <Section title={`Jugadores (${String(form.seats.length)})`}>
        <p className="mb-3 text-sm text-ink-300">
          Tócalos en el orden en que se sientan: ese orden desempata al repartir.
        </p>
        {players.length === 0 ? (
          <p className="text-sm font-semibold text-chip-300">
            No hay jugadores activos. Agrégalos primero en la pestaña Jugadores.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {players.map((player) => {
              const seat = form.seats.indexOf(player.id);
              return (
                <li key={player.id}>
                  <button
                    type="button"
                    aria-pressed={seat >= 0}
                    onClick={() => {
                      toggleSeat(player.id);
                    }}
                    className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 text-left font-semibold transition-all duration-200 active:scale-[0.98] ${seat >= 0 ? 'border-felt-500/50 bg-felt-800/70 text-ivory-50' : 'border-white/[0.06] bg-ink-850 text-ivory-300'}`}
                  >
                    <ChipAvatar name={player.name} size={36} faded={seat < 0} />
                    <span className="flex-1">{player.name}</span>
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold transition-all duration-200 ${seat >= 0 ? 'scale-100 bg-felt-500 text-ivory-50' : 'scale-90 border border-ink-600 text-transparent'}`}
                    >
                      {seat >= 0 ? seat + 1 : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {form.houseFee !== null && form.buyIn !== null ? (
        <p className="rounded-2xl bg-ink-850 px-4 py-3 text-sm text-ivory-300">
          Entrada de {formatPesos(form.buyIn)}; la casa cobra {formatPesos(form.houseFee)} al
          cierre.
        </p>
      ) : null}
      <ErrorText message={error} />
      <Button type="submit" icon="table" disabled={busy}>
        Abrir la mesa
      </Button>
      <Button variant="secondary" onClick={onCancel}>
        Cancelar
      </Button>
    </form>
  );
}
