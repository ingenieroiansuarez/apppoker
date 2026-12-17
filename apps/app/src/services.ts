import { UuidV7Generator, type Dependencies } from '@poker/application';
import { openDatabase, type SqlDriver } from '@poker/storage-sqlite';
import { WebCryptoPinHasher } from './web-crypto-pin-hasher';

export interface Platform {
  readonly now: () => number;
  readonly randomBytes: (length: number) => Uint8Array;
  readonly subtle: SubtleCrypto;
}

/** La plataforma real: la hora del celular y el WebCrypto del WebView. */
export const browserPlatform: Platform = {
  now: () => Date.now(),
  randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
  subtle: crypto.subtle,
};

/**
 * Arma las dependencias de los casos de uso sobre una base ya abierta: migra el esquema y conecta la
 * hora, los ids (UUIDv7) y el PIN (PBKDF2 con WebCrypto).
 */
export async function createDependencies(
  driver: SqlDriver,
  platform: Platform = browserPlatform,
): Promise<Dependencies> {
  const clock = { now: platform.now };
  return {
    uow: await openDatabase(driver, platform.now()),
    clock,
    ids: new UuidV7Generator(clock, platform.randomBytes),
    pins: new WebCryptoPinHasher(platform.subtle, platform.randomBytes),
  };
}
