import { err, ok, type Result } from '@poker/core';
import { appError, type AppError } from '../errors';
import type { Actor, Session } from '../model';
import type { Dependencies, Repositories } from '../ports';

export type AppResult<T> = Result<T, AppError>;

export const BANKER: Actor = { kind: 'banker' };

/** Contexto de un caso de uso dentro de su transacción. */
export interface Tx {
  readonly repos: Repositories;
  readonly deps: Dependencies;
  readonly now: number;
}

/**
 * Corre un caso de uso en una transacción. Regla: se valida todo antes de escribir; la transacción se
 * confirma aunque el resultado sea un error de negocio (por ejemplo, para guardar un intento fallido de
 * PIN). Solo una excepción la deshace.
 */
export function inTransaction<T>(
  deps: Dependencies,
  work: (tx: Tx) => Promise<AppResult<T>>,
): Promise<AppResult<T>> {
  return deps.uow.run((repos) => work({ repos, deps, now: deps.clock.now() }));
}

export async function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  entity: { readonly type: string; readonly id: string },
  before: unknown,
  after: unknown,
): Promise<void> {
  await tx.repos.audit.append({
    id: tx.deps.ids.next(),
    at: tx.now,
    actor,
    action,
    entityType: entity.type,
    entityId: entity.id,
    before,
    after,
  });
}

export function notFound(entity: string, id: string): AppResult<never> {
  return err(appError('NOT_FOUND', { entity, id }));
}

export async function loadSession(tx: Tx, sessionId: string): Promise<AppResult<Session>> {
  const session = await tx.repos.sessions.get(sessionId);
  return session === null ? notFound('session', sessionId) : ok(session);
}

/** Texto obligatorio, sin espacios sobrantes. */
export function requiredText(value: string, field: string): AppResult<string> {
  const trimmed = value.trim();
  return trimmed.length === 0 ? err(appError('INVALID_INPUT', { field })) : ok(trimmed);
}

export function positivePesos(value: number, field: string): AppResult<number> {
  return Number.isSafeInteger(value) && value > 0
    ? ok(value)
    : err(appError('INVALID_INPUT', { field }));
}

export function nonNegativeInt(value: number, field: string): AppResult<number> {
  return Number.isSafeInteger(value) && value >= 0
    ? ok(value)
    : err(appError('INVALID_INPUT', { field }));
}
