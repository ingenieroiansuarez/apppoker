import { describe, expect, it } from 'vitest';
import { sha256HexOfBytes } from '@poker/core';
import {
  base64ToBytes,
  bytesToBase64,
  createPhotos,
  photoPath,
  type PhotoCapture,
  type PhotoFiles,
} from './photos';

describe('base64', () => {
  it('ida y vuelta con todos los valores de un byte', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('coincide con el base64 estándar', () => {
    expect(bytesToBase64(new TextEncoder().encode('Póker'))).toBe('UMOza2Vy');
    expect([...base64ToBytes('UMOza2Vy')]).toEqual([...new TextEncoder().encode('Póker')]);
  });
});

describe('base64 de una foto grande', () => {
  it('no revienta con más de 32 KB (va por pedazos)', () => {
    const bytes = Uint8Array.from({ length: 200_000 }, (_, i) => (i * 7) % 256);
    expect([...base64ToBytes(bytesToBase64(bytes))]).toEqual([...bytes]);
  });
});

function memoryFiles(corrupt = false): PhotoFiles & { readonly saved: Map<string, Uint8Array> } {
  const saved = new Map<string, Uint8Array>();
  return {
    saved,
    write: (path, bytes) => {
      saved.set(path, corrupt ? new Uint8Array([0]) : bytes);
      return Promise.resolve();
    },
    read: (path) => Promise.resolve(saved.get(path) ?? null),
  };
}

const camera = (bytes: Uint8Array | null): PhotoCapture => ({
  pick: () => Promise.resolve(bytes),
});

describe('fotos de comprobantes', () => {
  const raw = new Uint8Array([1, 2, 3, 4, 5]);
  const half = (bytes: Uint8Array) => Promise.resolve(bytes.slice(0, 3));

  it('achica, guarda con su SHA-256 como nombre y devuelve la huella de lo guardado', async () => {
    const files = memoryFiles();
    const photos = createPhotos(camera(raw), files, half);
    const stored = await photos.capture('camera');
    const expected = sha256HexOfBytes(new Uint8Array([1, 2, 3]));
    expect(stored).toEqual({ sha256: expected, bytes: 3 });
    expect([...(files.saved.get(photoPath(expected)) ?? [])]).toEqual([1, 2, 3]);
    expect(await photos.dataUrl(expected)).toBe('data:image/jpeg;base64,AQID');
  });

  it('si se cancela no guarda nada', async () => {
    const files = memoryFiles();
    expect(await createPhotos(camera(null), files, half).capture('gallery')).toBeNull();
    expect(files.saved.size).toBe(0);
  });

  it('si lo guardado no coincide, falla en vez de dejar una huella falsa', async () => {
    const photos = createPhotos(camera(raw), memoryFiles(true), half);
    await expect(photos.capture('camera')).rejects.toThrow('no quedó bien guardada');
  });

  it('una foto que no está en este celular es null', async () => {
    expect(await createPhotos(camera(raw), memoryFiles(), half).dataUrl('ab')).toBeNull();
  });
});
