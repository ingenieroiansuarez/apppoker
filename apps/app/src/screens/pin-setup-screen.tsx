import { setBankerPin } from '@poker/application';
import { useState } from 'react';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import { NewPinFlow } from '../new-pin-flow';
import { RestoreBackup } from '../restore-backup';
import { Button, PinPad } from '../ui';

/**
 * Crea o cambia el PIN del banquero. El nuevo se pide dos veces; si ya hay uno, primero se pide el
 * actual (y si está malo, se vuelve a pedir).
 */
export function PinSetupScreen({
  hasPin,
  onDone,
  onCancel,
  onRestored,
}: {
  readonly hasPin: boolean;
  readonly onDone: () => void;
  /** Al cambiar el PIN: volver sin cambiarlo. */
  readonly onCancel?: () => void;
  /** En la primera apertura: se restauró un respaldo de otro celular. */
  readonly onRestored?: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [current, setCurrent] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ readonly round: number; readonly text: string } | null>(
    null,
  );

  const cancel =
    onCancel === undefined ? null : (
      <Button variant="secondary" onClick={onCancel}>
        Cancelar
      </Button>
    );
  if (hasPin && current === null) {
    return (
      <div className="flex flex-col gap-4">
        <PinPad
          key={`current-${String(notice?.round ?? 0)}`}
          title="Escribe tu PIN actual"
          initialError={notice?.text ?? null}
          onComplete={(pin) => {
            setCurrent(pin);
            return Promise.resolve(null);
          }}
        />
        {cancel}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <NewPinFlow
        title={hasPin ? 'Escribe el PIN nuevo' : 'Crea tu PIN de banquero'}
        onPin={async (pin) => {
          const result = await setBankerPin(deps, { newPin: pin, currentPin: current });
          if (result.ok) {
            onDone();
            return null;
          }
          if (hasPin) {
            // El PIN actual estaba malo: se vuelve a pedir desde el principio.
            setNotice({ round: (notice?.round ?? 0) + 1, text: messageFor(result.error) });
            setCurrent(null);
            return null;
          }
          return messageFor(result.error);
        }}
      />
      {cancel}
      {onRestored === undefined ? null : (
        <div className="surface flex flex-col gap-2 p-4">
          <p className="text-sm text-ink-300">
            ¿Vienes de otro celular o reinstalaste la app? Restaura el respaldo y entras con tu PIN
            de siempre.
          </p>
          <RestoreBackup onRestored={onRestored} />
        </div>
      )}
    </div>
  );
}
