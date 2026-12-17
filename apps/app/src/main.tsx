import { Capacitor } from '@capacitor/core';
import { SqlJsDriver } from '@poker/storage-sqlite';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { App } from './App';
import type { DeviceServices } from './device';
import { runSelfTest } from './self-test';
import './index.css';

/**
 * En el celular: el SQLite nativo, la cámara y las alarmas (se cargan solo allí). En la web: sql.js.
 */
async function start(): Promise<{
  selfTest: () => ReturnType<typeof runSelfTest>;
  device: DeviceServices | undefined;
}> {
  if (Capacitor.isNativePlatform()) {
    const [{ openScratchDatabase, discardScratchDatabases }, { androidDevice }] = await Promise.all(
      [import('./native/native-databases'), import('./native/android-device')],
    );
    const selfTest = async () => {
      try {
        return await runSelfTest(openScratchDatabase);
      } finally {
        await discardScratchDatabases();
      }
    };
    return { selfTest, device: androidDevice };
  }
  const openDriver = () => SqlJsDriver.open({ locateFile: () => wasmUrl });
  return { selfTest: () => runSelfTest(openDriver), device: undefined };
}

const root = document.getElementById('root');
if (root === null) throw new Error('Falta el elemento #root en index.html');

void start().then(({ selfTest, device }) => {
  createRoot(root).render(
    <StrictMode>
      <App runSelfTest={selfTest} device={device} />
    </StrictMode>,
  );
});
