import { KeepAwake } from '@capacitor-community/keep-awake';
import type { ScreenAwake } from '../keep-awake';

export const androidScreenAwake: ScreenAwake = {
  set: (awake) => (awake ? KeepAwake.keepAwake() : KeepAwake.allowSleep()),
};
