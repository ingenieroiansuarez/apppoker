import { SqlJsDriver } from '@poker/storage-sqlite';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { App } from './App';
import { runSelfTest } from './self-test';
import './index.css';

const openDriver = () => SqlJsDriver.open({ locateFile: () => wasmUrl });
const selfTest = () => runSelfTest(openDriver);

const root = document.getElementById('root');
if (root === null) throw new Error('Falta el elemento #root en index.html');

createRoot(root).render(
  <StrictMode>
    <App runSelfTest={selfTest} />
  </StrictMode>,
);
