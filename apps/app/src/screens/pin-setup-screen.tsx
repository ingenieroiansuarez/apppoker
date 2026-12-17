import { setBankerPin } from '@poker/application';
import { useState } from 'react';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import { NewPinFlow } from '../new-pin-flow';
import { PinPad } from '../ui';

/**
 * Crea o cambia el PIN del banquero. El nuevo se pide dos veces; si ya hay uno, primero se pide el
 * actual (y si está malo, se vuelve a pedir).
 */
export function PinSetupScreen({
  hasPin,
  onDone,
}: {
  readonly hasPin: boolean;
  readonly onDone: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [current, setCurrent] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ readonly round: number; readonly text: string } | null>(
    null,
  );

  if (hasPin && current === null) {
    return (
      <PinPad
        key={`current-${String(notice?.round ?? 0)}`}
        title="Escribe tu PIN actual"
        initialError={notice?.text ?? null}
        onComplete={(pin) => {
          setCurrent(pin);
          return Promise.resolve(null);
        }}
      />
    );
  }
  return (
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
  );
}
