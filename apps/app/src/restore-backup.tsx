import { useRef, useState } from 'react';
import { RESTORE_MESSAGES, useBackups } from './backups';
import { Button, ErrorText } from './ui';

/**
 * "Restaurar un respaldo": escoge el archivo (Documentos/CuentasPoker, WhatsApp, Drive…) y lo
 * restaura. Solo funciona en una app sin jugadores ni mesas.
 */
export function RestoreBackup({
  onRestored,
  label = 'Restaurar un respaldo',
}: {
  readonly onRestored: () => void;
  readonly label?: string;
}): React.JSX.Element | null {
  const backups = useBackups();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (backups === null) return null;

  const restore = async (file: File): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await backups.restore(await file.text());
      if (result.ok) {
        onRestored();
        return;
      }
      setError(RESTORE_MESSAGES[result.reason]);
    } catch {
      setError('No se pudo leer ese archivo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Archivo de respaldo"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file !== undefined) void restore(file);
        }}
      />
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => {
          input.current?.click();
        }}
      >
        {busy ? 'Restaurando…' : label}
      </Button>
      {error === null ? null : <ErrorText message={error} />}
    </div>
  );
}
