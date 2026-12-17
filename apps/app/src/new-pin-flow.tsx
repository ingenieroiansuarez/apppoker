import { useState } from 'react';
import { PinPad } from './ui';

/**
 * Pide un PIN nuevo dos veces y, si coinciden, lo entrega a `onPin`. Si no coinciden, o si `onPin`
 * devuelve un error, vuelve a empezar con el motivo a la vista.
 */
export function NewPinFlow({
  title,
  onPin,
}: {
  readonly title: string;
  readonly onPin: (pin: string) => Promise<string | null>;
}): React.JSX.Element {
  const [first, setFirst] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ readonly round: number; readonly text: string } | null>(
    null,
  );
  const round = notice?.round ?? 0;

  const restart = (text: string): null => {
    setFirst(null);
    setNotice({ round: round + 1, text });
    return null;
  };

  if (first === null) {
    return (
      <PinPad
        key={`first-${String(round)}`}
        title={title}
        initialError={notice?.text ?? null}
        onComplete={(pin) => {
          setFirst(pin);
          return Promise.resolve(null);
        }}
      />
    );
  }
  return (
    <PinPad
      key={`confirm-${String(round)}`}
      title="Escríbelo otra vez"
      onComplete={async (pin) => {
        if (pin !== first) return restart('No coinciden. Empieza otra vez.');
        const error = await onPin(pin);
        return error === null ? null : restart(error);
      }}
    />
  );
}
