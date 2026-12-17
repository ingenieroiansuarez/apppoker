import type { ReactNode } from 'react';
import { Button } from '../ui';

/** Pantalla para pasarle el celular al jugador: el PIN lo escribe él, nunca el banquero. */
export function HandOver({
  name,
  onCancel,
  children,
}: {
  readonly name: string;
  readonly onCancel?: () => void;
  readonly children: ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl bg-amber-300 px-3 py-2 text-center font-semibold text-amber-950">
        Pásale el celular a {name}
      </p>
      {children}
      {onCancel === undefined ? null : (
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      )}
    </div>
  );
}
