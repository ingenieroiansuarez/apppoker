import {
  createCashGame,
  createSimpleCashGame,
  getSettings,
  listPlayers,
  MAX_SIMPLE_PLAYERS,
  type Player,
} from '@poker/application';
import { formatPesos } from '@poker/core';
import { useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import {
  Button,
  ChipAvatar,
  ErrorText,
  groupThousands,
  NumberField,
  runBusy,
  Section,
} from '../ui';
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
  /** Con nombres (jugadores del grupo, foto y PIN) o sencilla (por número, docs/03). */
  readonly mode: 'group' | 'simple';
  /** Cuántos jugadores tiene la mesa sencilla. */
  readonly count: number;
}

/** Cuántos jugadores propone la mesa sencilla. */
export const DEFAULT_SIMPLE_COUNT = 8;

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
    let mounted = true;
    void Promise.all([getSettings(deps), listPlayers(deps)]).then(([settings, all]) => {
      if (!mounted) return;
      const active = sortPlayers(all.filter((p) => p.active));
      setPlayers(active);
      setForm({
        // Sin jugadores en el grupo, lo natural es la mesa sencilla.
        mode: active.length === 0 ? 'simple' : 'group',
        count: DEFAULT_SIMPLE_COUNT,
        houseFee: settings.defaultHouseFee,
        chipValue: settings.defaultChipValue,
        buyIn: 100_000,
        allowRebuy: true,
        rebuy: 100_000,
        seats: [],
      });
    });
    return () => {
      mounted = false;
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
    if (form.mode === 'group' && form.seats.length === 0) {
      setError('Escoge los jugadores de la mesa.');
      return;
    }
    const table = {
      houseFee: form.houseFee,
      buyIn: { amount: form.buyIn, chips: buyInChips },
      rebuy:
        form.allowRebuy && form.rebuy !== null && rebuyChips !== null
          ? { amount: form.rebuy, chips: rebuyChips }
          : null,
    };
    await runBusy(setBusy, setError, async () => {
      const result =
        form.mode === 'simple'
          ? await createSimpleCashGame(deps, { ...table, playerCount: form.count })
          : await createCashGame(deps, { ...table, playerIds: form.seats });
      if (!result.ok) return messageFor(result.error);
      onCreated(result.value.id);
      return null;
    });
  };

  const chipsHint = (chips: number | null): string => {
    if (form.chipValue === null || form.chipValue === 0) {
      return 'Escribe el valor de la ficha (mayor que cero).';
    }
    return chips === null ? 'No da fichas enteras.' : `Son ${groupThousands(chips)} fichas.`;
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <ModePicker
        mode={form.mode}
        onChange={(mode) => {
          edit({ mode });
        }}
      />
      <Section title={form.mode === 'simple' ? 'Mesa sencilla nueva' : 'Mesa libre nueva'}>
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

      {form.mode === 'simple' ? (
        <PlayerCount
          count={form.count}
          onChange={(count) => {
            edit({ count });
          }}
        />
      ) : (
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
      )}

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

const MODES = [
  {
    id: 'simple',
    title: 'Sencilla',
    detail: 'Solo la cantidad. Jugador 1, 2, 3… Sin foto ni PIN.',
  },
  {
    id: 'group',
    title: 'Con nombres',
    detail: 'Jugadores del grupo. Foto y PIN en cada movimiento.',
  },
] as const;

/** Sencilla o con nombres: se escoge en cada mesa. */
function ModePicker({
  mode,
  onChange,
}: {
  readonly mode: Form['mode'];
  readonly onChange: (mode: Form['mode']) => void;
}): React.JSX.Element {
  return (
    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="sr-only">Tipo de mesa</legend>
      {MODES.map((item) => {
        const current = mode === item.id;
        return (
          <label
            key={item.id}
            className={`flex cursor-pointer flex-col gap-1 rounded-2xl border p-3 transition-all duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-chip-400 ${current ? 'border-chip-500/70 bg-gradient-to-b from-chip-900/70 to-ink-900 text-ivory-50' : 'border-white/[0.07] bg-ink-850 text-ivory-300'}`}
          >
            <input
              type="radio"
              name="mode"
              value={item.id}
              checked={current}
              onChange={() => {
                onChange(item.id);
              }}
              className="sr-only"
            />
            <span className="flex items-center gap-2 font-display text-lg font-bold">
              <span
                className={`h-3 w-3 rounded-full border-2 ${current ? 'border-chip-300 bg-chip-500' : 'border-ink-400'}`}
              />
              {item.title}
            </span>
            <span className="text-xs leading-snug text-ink-300">{item.detail}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** Cuántos jugadores tiene la mesa sencilla, con botones grandes de menos y más. */
function PlayerCount({
  count,
  onChange,
}: {
  readonly count: number;
  readonly onChange: (count: number) => void;
}): React.JSX.Element {
  const step = (delta: number): void => {
    onChange(Math.min(MAX_SIMPLE_PLAYERS, Math.max(1, count + delta)));
  };
  return (
    <Section title="Jugadores">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label="Uno menos"
          disabled={count <= 1}
          onClick={() => {
            step(-1);
          }}
          className="flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-ink-800 font-display text-3xl font-bold text-ivory-50 transition-transform active:scale-90 disabled:opacity-40"
        >
          −
        </button>
        <p className="text-center">
          <output
            aria-live="polite"
            aria-label="Cantidad de jugadores"
            className="block font-display text-6xl font-extrabold text-ivory-50 tabular"
          >
            {count}
          </output>
          <span className="text-sm text-ink-300">jugadores</span>
        </p>
        <button
          type="button"
          aria-label="Uno más"
          disabled={count >= MAX_SIMPLE_PLAYERS}
          onClick={() => {
            step(1);
          }}
          className="flex h-16 w-16 items-center justify-center rounded-full border border-felt-500/50 bg-felt-700 font-display text-3xl font-bold text-ivory-50 transition-transform active:scale-90 disabled:opacity-40"
        >
          +
        </button>
      </div>
      <ul aria-hidden="true" className="mt-4 flex flex-wrap justify-center gap-1.5">
        {Array.from({ length: count }, (_, index) => (
          <li key={index}>
            <ChipAvatar name={String(index + 1)} size={34} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-center text-xs text-ink-400">
        Cada uno es un número solo por esta noche. Durante la noche le puedes poner nombre.
      </p>
    </Section>
  );
}
