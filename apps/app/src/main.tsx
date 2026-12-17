import { Capacitor } from '@capacitor/core';
import type { Dependencies } from '@poker/application';
import { SqlJsDriver } from '@poker/storage-sqlite';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { App } from './App';
import type { DeviceServices } from './device';
import { runSelfTest } from './self-test';
import { createDependencies } from './services';
import { createWebPhotos, type Photos } from './photos';
import './index.css';

/**
 * En el celular: la base de la plata y el SQLite nativo, la cámara y las alarmas (se cargan solo allí). En la web: sql.js.
 */
async function start(): Promise<{
  deps: Dependencies;
  photos: Photos;
  selfTest: () => ReturnType<typeof runSelfTest>;
  device: DeviceServices | undefined;
}> {
  if (Capacitor.isNativePlatform()) {
    const [
      { openMainDatabase, openScratchDatabase, discardScratchDatabases },
      { androidDevice },
      { androidPhotos },
    ] = await Promise.all([
      import('./native/native-databases'),
      import('./native/android-device'),
      import('./native/android-photos'),
    ]);
    const deps = await createDependencies(await openMainDatabase());
    const selfTest = async () => {
      try {
        return await runSelfTest(openScratchDatabase);
      } finally {
        await discardScratchDatabases();
      }
    };
    return { deps, photos: androidPhotos, selfTest, device: androidDevice };
  }
  // En la web la base vive en memoria: sirve para desarrollar y para las pruebas E2E.
  const openDriver = () => SqlJsDriver.open({ locateFile: () => wasmUrl });
  const deps = await createDependencies(await openDriver());
  return {
    deps,
    photos: createWebPhotos(),
    selfTest: () => runSelfTest(openDriver),
    device: undefined,
  };
}

const root = document.getElementById('root');
if (root === null) throw new Error('Falta el elemento #root en index.html');

void start().then(({ deps, photos, selfTest, device }) => {
  createRoot(root).render(
    <StrictMode>
      <App deps={deps} photos={photos} runSelfTest={selfTest} device={device} showSplash />
    </StrictMode>,
  );
});
