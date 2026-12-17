import { unlockApp } from '@poker/application';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import { PinPad } from '../ui';

/** Abre la app con el PIN del banquero. */
export function UnlockScreen({
  onUnlocked,
}: {
  readonly onUnlocked: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  return (
    <PinPad
      title="Escribe tu PIN de banquero"
      onComplete={async (pin) => {
        const result = await unlockApp(deps, pin);
        if (result.ok) {
          onUnlocked();
          return null;
        }
        return messageFor(result.error);
      }}
    />
  );
}
