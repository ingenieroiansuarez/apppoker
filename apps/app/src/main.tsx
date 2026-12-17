import { Capacitor } from '@capacitor/core';
import type { Dependencies } from '@poker/application';
import { SqlJsDriver } from '@poker/storage-sqlite';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { App, CrashScreen, StartupError } from './App';
import type { BackupFiles } from './backups';
import type { ContactPicker } from './contacts';
import type { DeviceServices } from './device';
import type { BlindAlarms } from './blind-alarms';
import type { ScreenAwake } from './keep-awake';
import { setHaptics } from './haptics';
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
  contacts: ContactPicker | null;
  backupFiles: BackupFiles | undefined;
  screenAwake: ScreenAwake | null;
  blindAlarms: BlindAlarms | null;
}> {
  if (Capacitor.isNativePlatform()) {
    const [
      { openMainDatabase, openScratchDatabase, discardScratchDatabases },
      { androidDevice },
      { androidPhotos },
      { androidContacts },
      { androidBackupFiles },
      { listenToBackButton },
      { androidScreenAwake },
      { androidBlindAlarms },
      { androidHaptics },
    ] = await Promise.all([
      import('./native/native-databases'),
      import('./native/android-device'),
      import('./native/android-photos'),
      import('./native/android-contacts'),
      import('./native/android-backup-files'),
      import('./native/android-back-button'),
      import('./native/android-keep-awake'),
      import('./native/android-blind-alarms'),
      import('./native/android-haptics'),
    ]);
    setHaptics(androidHaptics);
    await listenToBackButton();
    const deps = await createDependencies(await openMainDatabase());
    const selfTest = async () => {
      try {
        return await runSelfTest(openScratchDatabase);
      } finally {
        await discardScratchDatabases();
      }
    };
    return {
      deps,
      photos: androidPhotos,
      selfTest,
      device: androidDevice,
      contacts: androidContacts,
      backupFiles: androidBackupFiles,
      screenAwake: androidScreenAwake,
      blindAlarms: androidBlindAlarms,
    };
  }
  // En la web la base vive en memoria: sirve para desarrollar y para las pruebas E2E.
  const openDriver = () => SqlJsDriver.open({ locateFile: () => wasmUrl });
  const deps = await createDependencies(await openDriver());
  return {
    deps,
    photos: createWebPhotos(),
    selfTest: () => runSelfTest(openDriver),
    device: undefined,
    contacts: null,
    backupFiles: undefined,
    screenAwake: null,
    blindAlarms: null,
  };
}

const root = document.getElementById('root');
if (root === null) throw new Error('Falta el elemento #root en index.html');

const reactRoot = createRoot(root);
start().then(
  ({ deps, photos, selfTest, device, contacts, backupFiles, screenAwake, blindAlarms }) => {
    reactRoot.render(
      <StrictMode>
        <CrashScreen>
          <App
            deps={deps}
            photos={photos}
            runSelfTest={selfTest}
            device={device}
            contacts={contacts}
            screenAwake={screenAwake}
            blindAlarms={blindAlarms}
            {...(backupFiles === undefined ? {} : { backupFiles })}
            showSplash
          />
        </CrashScreen>
      </StrictMode>,
    );
  },
  (error: unknown) => {
    // Sin esto la app se queda en negro (por ejemplo, una base de una versión más nueva de la app).
    const message = error instanceof Error ? error.message : String(error);
    reactRoot.render(<StartupError message={`No se pudo abrir la base: ${message}`} />);
  },
);
