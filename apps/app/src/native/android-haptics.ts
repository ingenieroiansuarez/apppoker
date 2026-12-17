import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import type { HapticsDriver } from '../haptics';

/** Cada momento de la app con su vibración (ver DESIGN.md, "Movimiento"). */
export const androidHaptics: HapticsDriver = (kind) => {
  const done = (() => {
    switch (kind) {
      case 'tap':
        return Haptics.impact({ style: ImpactStyle.Light });
      case 'select':
        return Haptics.selectionChanged();
      case 'land':
        return Haptics.impact({ style: ImpactStyle.Medium });
      case 'heavy':
        return Haptics.impact({ style: ImpactStyle.Heavy });
      case 'success':
        return Haptics.notification({ type: NotificationType.Success });
      case 'warning':
        return Haptics.notification({ type: NotificationType.Warning });
      case 'error':
        return Haptics.notification({ type: NotificationType.Error });
    }
  })();
  done.catch(() => undefined);
};
