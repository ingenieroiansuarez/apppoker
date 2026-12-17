import { useState } from 'react';
import { Button, ErrorText, Section, TextField } from '../ui';

/** Rechazar o anular siempre lleva un motivo (nada se borra: queda en la auditoría). */
export function ReasonForm({
  title,
  detail,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  readonly title: string;
  readonly detail: string;
  readonly confirmLabel: string;
  readonly onConfirm: (reason: string) => Promise<string | null>;
  readonly onCancel: () => void;
}): React.JSX.Element {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Section title={title}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim().length === 0) {
            setError('Escribe el motivo.');
            return;
          }
          setBusy(true);
          void onConfirm(reason.trim()).then((failure) => {
            setBusy(false);
            setError(failure);
          });
        }}
      >
        <p className="text-sm text-emerald-200">{detail}</p>
        <TextField
          label="Motivo"
          value={reason}
          onChange={(value) => {
            setReason(value);
            setError(null);
          }}
        />
        <ErrorText message={error} />
        <Button type="submit" variant="danger" disabled={busy}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Volver
        </Button>
      </form>
    </Section>
  );
}
