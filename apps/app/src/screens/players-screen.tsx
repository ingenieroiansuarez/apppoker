import {
  createPlayer,
  listPlayers,
  resetPlayerPin,
  setPlayerActive,
  unlockApp,
  updatePlayer,
  type Player,
} from '@poker/application';
import { useCallback, useEffect, useState } from 'react';
import { useDeps } from '../deps-context';
import { BACK_LEVEL, useBackHandler } from '../back-button';
import { useScreenChange } from '../screen-change';
import { messageFor } from '../messages';
import { NewPinFlow } from '../new-pin-flow';
import { useContacts } from '../contacts';
import {
  BackButton,
  Button,
  ChipAvatar,
  ErrorText,
  Notice,
  PinPad,
  runBusy,
  Section,
  TextField,
} from '../ui';
import { Icon } from '../brand';
import { HandOver } from './hand-over';

const byName = new Intl.Collator('es-CO', { sensitivity: 'base' });

/** Los jugadores ordenados por nombre, como en una agenda. */
export function sortPlayers(players: readonly Player[]): Player[] {
  return [...players].sort((a, b) => byName.compare(a.name, b.name));
}

/** Otro jugador con el mismo nombre (sin importar mayúsculas ni tildes), para no confundirlos. */
export function sameNameAs(
  players: readonly Player[],
  name: string,
  exceptId: string | null,
): Player | null {
  const wanted = name.trim();
  return players.find((p) => p.id !== exceptId && byName.compare(p.name, wanted) === 0) ?? null;
}

type View =
  | { readonly kind: 'list' }
  | { readonly kind: 'new' }
  | { readonly kind: 'new-pin'; readonly name: string; readonly phone: string }
  | { readonly kind: 'detail'; readonly playerId: string }
  | { readonly kind: 'reset-pin'; readonly playerId: string; readonly bankerPin: string | null };

export function PlayersScreen(): React.JSX.Element {
  const deps = useDeps();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [view, setView] = useState<View>({ kind: 'list' });
  useScreenChange(view);
  useBackHandler(
    BACK_LEVEL.tab,
    view.kind === 'list'
      ? null
      : () => {
          setView(
            view.kind === 'reset-pin'
              ? { kind: 'detail', playerId: view.playerId }
              : view.kind === 'new-pin'
                ? { kind: 'new' }
                : { kind: 'list' },
          );
        },
  );
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setPlayers(sortPlayers(await listPlayers(deps)));
  }, [deps]);

  useEffect(() => {
    let active = true;
    void listPlayers(deps).then((list) => {
      if (active) setPlayers(sortPlayers(list));
    });
    return () => {
      active = false;
    };
  }, [deps]);

  if (players === null) {
    return (
      <p role="status" className="text-ink-300">
        Cargando…
      </p>
    );
  }

  const backToList = (message: string | null): void => {
    setNotice(message);
    setView({ kind: 'list' });
  };

  switch (view.kind) {
    case 'list':
      return (
        <PlayerList
          players={players}
          notice={notice}
          onNew={() => {
            setNotice(null);
            setView({ kind: 'new' });
          }}
          onOpen={(playerId) => {
            setNotice(null);
            setView({ kind: 'detail', playerId });
          }}
        />
      );
    case 'new':
      return (
        <PlayerForm
          title="Jugador nuevo"
          players={players}
          playerId={null}
          initial={{ name: '', phone: '' }}
          submitLabel="Seguir: su PIN"
          onCancel={() => {
            backToList(null);
          }}
          onSubmit={(name, phone) => {
            setView({ kind: 'new-pin', name, phone });
            return Promise.resolve(null);
          }}
        />
      );
    case 'new-pin':
      return (
        <HandOver
          name={view.name}
          onCancel={() => {
            setView({ kind: 'new' });
          }}
        >
          <NewPinFlow
            title={`${view.name}: crea tu PIN`}
            onPin={async (pin) => {
              const result = await createPlayer(deps, {
                name: view.name,
                phone: view.phone,
                pin,
              });
              if (!result.ok) return messageFor(result.error);
              await reload();
              backToList(`${result.value.name} quedó en el grupo.`);
              return null;
            }}
          />
        </HandOver>
      );
    case 'detail': {
      const player = players.find((p) => p.id === view.playerId);
      if (player === undefined) throw new Error(`Jugador ${view.playerId} no está en la lista`);
      return (
        <PlayerDetail
          player={player}
          players={players}
          onBack={() => {
            backToList(null);
          }}
          onChanged={async (message) => {
            await reload();
            setNotice(message);
          }}
          notice={notice}
          onResetPin={() => {
            setNotice(null);
            setView({ kind: 'reset-pin', playerId: player.id, bankerPin: null });
          }}
        />
      );
    }
    case 'reset-pin': {
      const player = players.find((p) => p.id === view.playerId);
      if (player === undefined) throw new Error(`Jugador ${view.playerId} no está en la lista`);
      const bankerPin = view.bankerPin;
      if (bankerPin === null) {
        // Solo la banca reinicia un PIN (docs/01).
        return (
          <div className="flex flex-col gap-4">
            <Section title={`PIN nuevo para ${player.name}`}>
              <p className="mb-4 text-sm text-ink-300">
                Primero la banca pone su PIN. Después le pasas el celular a {player.name}.
              </p>
              <PinPad
                title="PIN de la banca"
                onComplete={async (pin) => {
                  const result = await unlockApp(deps, pin);
                  if (!result.ok) return messageFor(result.error);
                  setView({ kind: 'reset-pin', playerId: player.id, bankerPin: pin });
                  return null;
                }}
              />
            </Section>
            <Button
              variant="secondary"
              onClick={() => {
                setView({ kind: 'detail', playerId: player.id });
              }}
            >
              Cancelar
            </Button>
          </div>
        );
      }
      return (
        <HandOver
          name={player.name}
          onCancel={() => {
            setView({ kind: 'detail', playerId: player.id });
          }}
        >
          <NewPinFlow
            title={`${player.name}: escribe tu PIN nuevo`}
            onPin={async (pin) => {
              const result = await resetPlayerPin(deps, {
                playerId: player.id,
                newPin: pin,
                bankerPin,
              });
              if (!result.ok) return messageFor(result.error);
              await reload();
              setNotice(`${player.name} tiene PIN nuevo.`);
              setView({ kind: 'detail', playerId: player.id });
              return null;
            }}
          />
        </HandOver>
      );
    }
  }
}

function PlayerList({
  players,
  notice,
  onNew,
  onOpen,
}: {
  readonly players: readonly Player[];
  readonly notice: string | null;
  readonly onNew: () => void;
  readonly onOpen: (playerId: string) => void;
}): React.JSX.Element {
  const active = players.filter((p) => p.active);
  const inactive = players.filter((p) => !p.active);
  return (
    <div className="flex flex-col gap-4">
      <Notice text={notice} />
      <Button variant="brand" icon="plus" onClick={onNew}>
        Agregar jugador
      </Button>
      <Section title={`En el grupo (${String(active.length)})`}>
        {active.length === 0 ? (
          <p className="text-sm text-ink-400">
            Todavía no hay jugadores. Agrega a los del grupo: cada uno crea su PIN en este celular.
          </p>
        ) : (
          <PlayerRows players={active} onOpen={onOpen} />
        )}
      </Section>
      {inactive.length === 0 ? null : (
        <details className="surface p-4">
          <summary className="min-h-8 cursor-pointer font-display font-bold text-ivory-300">
            Inactivos ({inactive.length})
          </summary>
          <div className="pt-3">
            <PlayerRows players={inactive} onOpen={onOpen} />
          </div>
        </details>
      )}
    </div>
  );
}

function PlayerRows({
  players,
  onOpen,
}: {
  readonly players: readonly Player[];
  readonly onOpen: (playerId: string) => void;
}): React.JSX.Element {
  return (
    <ul className="flex flex-col gap-2">
      {players.map((player) => (
        <li key={player.id}>
          <button
            type="button"
            onClick={() => {
              onOpen(player.id);
            }}
            className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-ink-850 px-3 py-2 text-left transition-transform active:scale-[0.98]"
          >
            <ChipAvatar name={player.name} size={42} faded={!player.active} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-ivory-50">{player.name}</span>
              <span className="text-sm text-ink-400">{player.phone ?? ''}</span>
            </span>
            <Icon name="chevron" size={18} className="text-ink-400" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function PlayerForm({
  title,
  players,
  playerId,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  readonly title: string;
  readonly players: readonly Player[];
  readonly playerId: string | null;
  readonly initial: { readonly name: string; readonly phone: string };
  readonly submitLabel: string;
  readonly onSubmit: (name: string, phone: string) => Promise<string | null>;
  readonly onCancel?: () => void;
}): React.JSX.Element {
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const contacts = useContacts();

  const fromContacts = async (picker: NonNullable<typeof contacts>): Promise<void> => {
    setError(null);
    try {
      const contact = await picker.pick();
      if (contact === null) return;
      setName(contact.name);
      setPhone(contact.phone ?? '');
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'No se pudo abrir los contactos del celular.',
      );
    }
  };

  const submit = async (): Promise<void> => {
    if (name.trim().length === 0) {
      setError('Escribe el nombre.');
      return;
    }
    const twin = sameNameAs(players, name, playerId);
    if (twin !== null) {
      setError(
        `Ya hay un jugador que se llama ${twin.name}${twin.active ? '' : ' (inactivo)'}. Usa otro nombre o un apodo.`,
      );
      return;
    }
    await runBusy(setBusy, setError, () => onSubmit(name.trim(), phone));
  };

  return (
    <Section title={title}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {contacts === null ? null : (
          <Button
            variant="secondary"
            icon="phone"
            onClick={() => {
              void fromContacts(contacts);
            }}
          >
            Buscar en mis contactos
          </Button>
        )}
        <TextField
          label="Nombre o apodo"
          value={name}
          onChange={(value) => {
            setName(value);
            setError(null);
          }}
        />
        <TextField
          label="Celular (opcional)"
          inputMode="tel"
          value={phone}
          onChange={setPhone}
          hint="Para mandarle el resumen por WhatsApp."
        />
        <ErrorText message={error} />
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel === undefined ? null : (
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </form>
    </Section>
  );
}

function PlayerDetail({
  player,
  players,
  notice,
  onBack,
  onChanged,
  onResetPin,
}: {
  readonly player: Player;
  readonly players: readonly Player[];
  readonly notice: string | null;
  readonly onBack: () => void;
  readonly onChanged: (message: string) => Promise<void>;
  readonly onResetPin: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleActive = async (): Promise<void> => {
    const result = await setPlayerActive(deps, { playerId: player.id, active: !player.active });
    setConfirming(false);
    if (!result.ok) {
      setError(messageFor(result.error));
      return;
    }
    await onChanged(
      result.value.active
        ? `${player.name} volvió al grupo.`
        : `${player.name} quedó inactivo. Su historial se conserva.`,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <BackButton label="Jugadores" onBack={onBack} />
      <Notice text={notice} />
      <PlayerForm
        key={`${player.name}|${player.phone ?? ''}`}
        title={player.active ? player.name : `${player.name} (inactivo)`}
        players={players}
        playerId={player.id}
        initial={{ name: player.name, phone: player.phone ?? '' }}
        submitLabel="Guardar cambios"
        onSubmit={async (name, phone) => {
          const result = await updatePlayer(deps, { playerId: player.id, name, phone });
          if (!result.ok) return messageFor(result.error);
          await onChanged('Cambios guardados.');
          return null;
        }}
      />
      <Section title="PIN y estado">
        <div className="flex flex-col gap-3">
          <Button variant="secondary" onClick={onResetPin}>
            Reiniciar su PIN
          </Button>
          {player.active && confirming ? (
            <div className="animate-rise flex flex-col gap-3 rounded-2xl border border-chip-500/50 bg-chip-900/30 p-3">
              <p className="text-sm text-ivory-300">
                {player.name} no aparecerá para mesas nuevas. No se borra nada: su historial y sus
                deudas se conservan, y se puede volver a activar.
              </p>
              <Button variant="danger" onClick={() => void toggleActive()}>
                Sí, desactivar a {player.name}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirming(false);
                }}
              >
                No
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                if (player.active) setConfirming(true);
                else void toggleActive();
              }}
            >
              {player.active ? 'Desactivar' : 'Volver a activar'}
            </Button>
          )}
          <ErrorText message={error} />
        </div>
      </Section>
    </div>
  );
}
