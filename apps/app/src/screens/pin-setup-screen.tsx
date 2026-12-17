import { setBankerPin } from '@poker/application';
import { useState } from 'react';
import { useDeps } from '../deps-context';
import { messageFor } from '../messages';
import { PinPad } from '../ui';

/**
 * Crea o cambia el PIN del banquero. Se pide dos veces para no equivocarse; si ya hay uno, primero se
 * pide el actual.
 */
export function PinSetupScreen({
  hasPin,
  onDone,
}: {
  readonly hasPin: boolean;
  readonly onDone: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const [step, setStep] = useState<
    | { readonly kind: 'current' }
    | { readonly kind: 'new'; readonly current: string | null }
    | { readonly kind: 'confirm'; readonly current: string | null; readonly first: string }
  >(hasPin ? { kind: 'current' } : { kind: 'new', current: null });
  const [notice, setNotice] = useState<{ readonly key: number; readonly text: string } | null>(
    null,
  );
  /** Vuelve a un paso anterior dejando el motivo a la vista. */
  const back = (next: typeof step, text: string): null => {
    setNotice({ key: (notice?.key ?? 0) + 1, text });
    setStep(next);
    return null;
  };
  const keyFor = (name: string): string => `${name}-${String(notice?.key ?? 0)}`;

  if (step.kind === 'current') {
    return (
      <PinPad
        key={keyFor('current')}
        title="Escribe tu PIN actual"
        initialError={notice?.text ?? null}
        onComplete={(pin) => {
          setNotice(null);
          setStep({ kind: 'new', current: pin });
          return Promise.resolve(null);
        }}
      />
    );
  }
  if (step.kind === 'new') {
    return (
      <PinPad
        key={keyFor('new')}
        title={hasPin ? 'Escribe el PIN nuevo' : 'Crea tu PIN de banquero'}
        initialError={notice?.text ?? null}
        onComplete={(pin) => {
          setNotice(null);
          setStep({ kind: 'confirm', current: step.current, first: pin });
          return Promise.resolve(null);
        }}
      />
    );
  }
  return (
    <PinPad
      key={keyFor('confirm')}
      title="Escríbelo otra vez"
      onComplete={async (pin) => {
        if (pin !== step.first) {
          return back({ kind: 'new', current: step.current }, 'No coinciden. Empieza otra vez.');
        }
        const result = await setBankerPin(deps, { newPin: pin, currentPin: step.current });
        if (result.ok) {
          onDone();
          return null;
        }
        return back(
          hasPin ? { kind: 'current' } : { kind: 'new', current: null },
          messageFor(result.error),
        );
      }}
    />
  );
}
