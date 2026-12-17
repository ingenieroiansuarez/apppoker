import type { ReactNode } from 'react';
import { Icon } from '../brand';
import { Button, ChipAvatar } from '../ui';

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
      <div className="animate-rise flex items-center gap-3 rounded-3xl border border-felt-500/30 bg-gradient-to-br from-felt-800 to-felt-950 px-4 py-3">
        <ChipAvatar name={name} size={44} />
        <p className="flex-1 font-display text-lg leading-tight font-bold text-ivory-50">
          Pásale el celular a {name}
        </p>
        <Icon name="phone" size={22} className="text-felt-300" />
      </div>
      {children}
      {onCancel === undefined ? null : (
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      )}
    </div>
  );
}
