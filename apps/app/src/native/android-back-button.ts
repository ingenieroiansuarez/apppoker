import { App } from '@capacitor/app';
import { handleBack } from '../back-button';

/** Conecta el Atrás de Android con las pantallas; si ninguna lo atiende, minimiza la app. */
export async function listenToBackButton(): Promise<void> {
  await App.addListener('backButton', () => {
    if (!handleBack()) void App.minimizeApp();
  });
}
