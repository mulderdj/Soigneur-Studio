// @ts-check
//
// The Android app (Capacitor): imported first by index.js. Bluetooth goes
// through the native plugin, and the screen stays on (the WebView may have
// no Screen Wake Lock). In a browser it does nothing.
//

import { KeepAwake } from '@capacitor-community/keep-awake';
import { installNativeBluetooth, isNativeApp } from './ble/native-bluetooth.js';

if(installNativeBluetooth()) {
    KeepAwake.keepAwake().catch(e => console.warn(':native :keep-awake', e));
}

export { isNativeApp };
