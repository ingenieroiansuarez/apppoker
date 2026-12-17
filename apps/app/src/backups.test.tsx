import { createPlayer, listPlayers, setBankerPin } from '@poker/application';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { createBackups, stamp, type BackupFiles, type BackupMemory } from './backups';
import { testDeps, testPhotos } from './testing/test-deps';

afterEach(cleanup);

const pending = () => new Promise<never>(() => undefined);

function memory(): BackupMemory & { readonly values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
  };
}

function files(automatic = true): BackupFiles & { readonly saved: Map<string, string> } {
  const saved = new Map<string, string>();
  return {
    automatic,
    saved,
    save: (name, text) => {
      saved.set(name, text);
      return Promise.resolve(`Documentos/CuentasPoker/${name}`);
    },
  };
}

function typePin(pin: string): void {
  for (const digit of pin) fireEvent.click(screen.getByRole('button', { name: digit }));
}

describe('respaldo automático', () => {
  it('guarda solo cuando algo cambió, con el id de esta instalación en el nombre', async () => {
    const deps = await testDeps();
    const disk = files();
    const mem = memory();
    const backups = createBackups(deps, disk, mem);
    if (backups === null) throw new Error('sin respaldo');

    const first = await backups.autoSave();
    expect(first).toMatch(/^Documentos\/CuentasPoker\/respaldo-automatico-[0-9a-f-]{8}\.json$/);
    expect(await backups.autoSave()).toBeNull();
    await createPlayer(deps, { name: 'Ana', phone: null, pin: '1111' });
    expect(await backups.autoSave()).toBe(first);
    expect(disk.saved.size).toBe(1);
    expect(backups.lastAutoSave()).not.toBeNull();
    expect(backups.lastError()).toBeNull();
  });

  it('en la web no hay respaldo automático (cada uno sería una descarga)', async () => {
    const backups = createBackups(await testDeps(), files(false), memory());
    expect(await backups?.autoSave()).toBeNull();
  });

  it('si no se puede escribir, lo recuerda para mostrarlo y reintenta después', async () => {
    const deps = await testDeps();
    let fail = true;
    const disk: BackupFiles = {
      automatic: true,
      save: () =>
        fail ? Promise.reject(new Error('Sin espacio')) : Promise.resolve('Documentos/x.json'),
    };
    const backups = createBackups(deps, disk, memory());
    expect(await backups?.autoSave()).toBeNull();
    expect(backups?.lastError()).toBe('Sin espacio');
    fail = false;
    expect(await backups?.autoSave()).toBe('Documentos/x.json');
    expect(backups?.lastError()).toBeNull();
  });

  it('el nombre del respaldo manual lleva fecha y hora', () => {
    expect(stamp(new Date(2026, 11, 17, 23, 5).getTime())).toBe('2026-12-17-2305');
  });
});

describe('restaurar en un celular nuevo', () => {
  it('desde la primera pantalla: entra con el PIN de siempre y están los jugadores', async () => {
    const old = await testDeps();
    await setBankerPin(old, { newPin: '2580', currentPin: null });
    await createPlayer(old, { name: 'Ana', phone: null, pin: '1111' });
    const disk = files();
    await createBackups(old, disk, memory())?.saveNow();
    const [text] = [...disk.saved.values()];

    const fresh = await testDeps();
    render(
      <App deps={fresh} photos={testPhotos()} runSelfTest={pending} backupMemory={memory()} />,
    );
    await screen.findByText('Crea tu PIN de banquero');
    fireEvent.change(screen.getByLabelText('Archivo de respaldo'), {
      target: { files: [new File([text ?? ''], 'respaldo.json', { type: 'application/json' })] },
    });
    await screen.findByText('Escribe tu PIN de banquero');
    typePin('2580');
    expect(await screen.findByRole('navigation', { name: 'Secciones' })).toBeDefined();
    expect((await listPlayers(fresh)).map((p) => p.name)).toEqual(['Ana']);
  });

  it('un archivo que no es respaldo se explica y no cambia nada', async () => {
    render(
      <App
        deps={await testDeps()}
        photos={testPhotos()}
        runSelfTest={pending}
        backupMemory={memory()}
      />,
    );
    await screen.findByText('Crea tu PIN de banquero');
    fireEvent.change(screen.getByLabelText('Archivo de respaldo'), {
      target: { files: [new File(['hola'], 'foto.json')] },
    });
    expect(
      await screen.findByText('Ese archivo no es un respaldo de Cuentas Póker, o está dañado.'),
    ).toBeDefined();
    expect(screen.getByText('Crea tu PIN de banquero')).toBeDefined();
  });

  it('en Ajustes se guarda uno ahora; restaurar encima de datos se niega', async () => {
    const deps = await testDeps();
    await setBankerPin(deps, { newPin: '2580', currentPin: null });
    await createPlayer(deps, { name: 'Ana', phone: null, pin: '1111' });
    const disk = files();
    render(
      <App
        deps={deps}
        photos={testPhotos()}
        runSelfTest={pending}
        backupFiles={disk}
        backupMemory={memory()}
      />,
    );
    await screen.findByText('Escribe tu PIN de banquero');
    typePin('2580');
    fireEvent.click(await screen.findByRole('button', { name: /Ajustes/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Guardar un respaldo ahora/ }));
    expect(
      await screen.findByText(/Respaldo guardado en Documentos\/CuentasPoker\/respaldo-/),
    ).toBeDefined();
    const text = [...disk.saved.entries()].find(([name]) => !name.includes('automatico'))?.[1];

    fireEvent.change(screen.getByLabelText('Archivo de respaldo'), {
      target: { files: [new File([text ?? ''], 'respaldo.json')] },
    });
    expect(await screen.findByText(/Este celular ya tiene jugadores o mesas/)).toBeDefined();
  });
});
