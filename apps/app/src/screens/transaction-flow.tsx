import {
  attachTransactionPhoto,
  authorizeTransaction,
  confirmTransactionWithPin,
  rejectTransaction,
  type SessionTransaction,
} from '@poker/application';
import { formatPesos } from '@poker/core';
import { useEffect, useState } from 'react';
import { useDeps, usePhotos } from '../deps-context';
import { KIND_LABEL, METHOD_LABEL } from '../labels';
import { messageFor } from '../messages';
import type { PhotoSource } from '../photos';
import { Button, ErrorText, groupThousands, PinPad, Section, StepChips } from '../ui';

const STEPS = ['Método', 'Foto', 'PIN', 'Autorizar'] as const;
import { HandOver } from './hand-over';
import { ReasonForm } from './reason-form';

/** "Recarga de $100.000 por Nequi (10.000 fichas)". */
export function describeTransaction(transaction: SessionTransaction): string {
  return `${KIND_LABEL[transaction.kind]} de ${formatPesos(transaction.amount)} por ${METHOD_LABEL[transaction.method]} (${groupThousands(transaction.chips)} fichas)`;
}

/**
 * Lleva un movimiento de pendiente a autorizado, paso a paso: foto del comprobante, PIN del jugador
 * y autorización del banquero. Se puede salir en cualquier paso y seguir después; mientras tanto el
 * jugador queda BLOQUEADO. En cualquier paso se puede rechazar con motivo.
 */
export function TransactionFlow({
  transaction: initial,
  playerName,
  onFinished,
  onLeave,
}: {
  readonly transaction: SessionTransaction;
  readonly playerName: string;
  /** Se autorizó o se rechazó. */
  readonly onFinished: (message: string) => void;
  /** Salir sin terminar; el movimiento queda pendiente. */
  readonly onLeave: () => void;
}): React.JSX.Element {
  const deps = useDeps();
  const photos = usePhotos();
  const [transaction, setTransaction] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const description = describeTransaction(transaction);

  if (rejecting) {
    return (
      <ReasonForm
        title={`Rechazar: ${playerName}`}
        detail={`${description}. El movimiento no cuenta y queda en el historial con el motivo.`}
        confirmLabel="Rechazar el movimiento"
        onCancel={() => {
          setRejecting(false);
        }}
        onConfirm={async (reason) => {
          const result = await rejectTransaction(deps, {
            transactionId: transaction.id,
            reason,
          });
          if (!result.ok) return messageFor(result.error);
          onFinished(
            `Se rechazó la ${KIND_LABEL[transaction.kind].toLowerCase()} de ${playerName}.`,
          );
          return null;
        }}
      />
    );
  }

  const takePhoto = async (source: PhotoSource): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const photo = await photos.capture(source);
      if (photo !== null) {
        const result = await attachTransactionPhoto(deps, {
          transactionId: transaction.id,
          photoSha256: photo.sha256,
        });
        if (result.ok) setTransaction(result.value);
        else setError(messageFor(result.error));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        onClick={() => {
          setRejecting(true);
        }}
      >
        Rechazar
      </Button>
      <Button variant="secondary" onClick={onLeave}>
        Seguir después
      </Button>
    </div>
  );

  if (transaction.photoSha256 === null) {
    return (
      <div className="flex flex-col gap-4">
        <StepChips steps={STEPS} current={1} />
        <Section title={`${playerName}: foto del comprobante`}>
          <p className="mb-4 text-sm text-ink-300">
            {description}. Toma la foto de la transferencia o de los billetes.
          </p>
          <div className="flex flex-col gap-3">
            <Button icon="camera" disabled={busy} onClick={() => void takePhoto('camera')}>
              Tomar foto
            </Button>
            <Button
              variant="secondary"
              icon="image"
              disabled={busy}
              onClick={() => void takePhoto('gallery')}
            >
              Elegir de la galería
            </Button>
            {busy ? (
              <p role="status" className="text-sm text-ink-300">
                Guardando la foto…
              </p>
            ) : null}
            <ErrorText message={error} />
          </div>
        </Section>
        {footer}
      </div>
    );
  }

  if (transaction.confirmedAt === null) {
    return (
      <div className="flex flex-col gap-4">
        <StepChips steps={STEPS} current={2} />
        <HandOver name={playerName}>
          <p className="text-center text-sm text-ink-300">
            {playerName}, con tu PIN confirmas: {description}.
          </p>
          <PinPad
            title="Escribe tu PIN"
            onComplete={async (pin) => {
              const result = await confirmTransactionWithPin(deps, {
                transactionId: transaction.id,
                pin,
              });
              if (!result.ok) return messageFor(result.error);
              setTransaction(result.value);
              return null;
            }}
          />
        </HandOver>
        {footer}
      </div>
    );
  }

  const authorize = async (): Promise<void> => {
    setBusy(true);
    const result = await authorizeTransaction(deps, { transactionId: transaction.id });
    setBusy(false);
    if (!result.ok) {
      setError(messageFor(result.error));
      return;
    }
    onFinished(
      `${playerName}: ${KIND_LABEL[transaction.kind].toLowerCase()} autorizada. Entrégale ${groupThousands(transaction.chips)} fichas.`,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <StepChips steps={STEPS} current={3} />
      <Section title={`Autorizar: ${playerName}`}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-300">
            {description}. {playerName} ya confirmó con su PIN. Revisa que la plata llegó.
          </p>
          <PhotoPreview sha256={transaction.photoSha256} />
          <ErrorText message={error} />
          <Button icon="check" disabled={busy} onClick={() => void authorize()}>
            La plata llegó: autorizar
          </Button>
        </div>
      </Section>
      {footer}
    </div>
  );
}

/** La foto guardada del comprobante. */
export function PhotoPreview({ sha256 }: { readonly sha256: string }): React.JSX.Element {
  const photos = usePhotos();
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void photos.dataUrl(sha256).then((found) => {
      if (active) setUrl(found);
    });
    return () => {
      active = false;
    };
  }, [photos, sha256]);
  if (url === undefined) return <p className="text-sm text-ink-300">Cargando la foto…</p>;
  if (url === null) {
    return <p className="text-sm font-semibold text-chip-300">La foto no está en este celular.</p>;
  }
  return (
    <img
      src={url}
      alt="Comprobante"
      className="max-h-80 w-full rounded-2xl border border-white/10 bg-black object-contain"
    />
  );
}
