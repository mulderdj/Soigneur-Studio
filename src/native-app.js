// @ts-check
//
// The Android app (Capacitor): imported first by index.js. Bluetooth goes
// through the native plugin, the screen stays on (the WebView may have no
// Screen Wake Lock), and full screen hides the system bars. In a browser it
// does nothing.
//

import { SystemBars } from '@capacitor/core';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { installNativeBluetooth, isNativeApp } from './ble/native-bluetooth.js';
import { installNativeGeolocation } from './gps-native.js';
import { startCutout } from './native-cutout.js';

if(installNativeBluetooth()) {
    installNativeGeolocation();   // GPS from the phone, kept going in the background
    startCutout();                // full screen: the header beside the camera hole, not below it
    KeepAwake.keepAwake().catch(e => console.warn(':native :keep-awake', e));
    // Full screen hides Android's status and navigation bars too (a swipe from the edge shows them for a moment)
    window.addEventListener('app:fullscreen', e => {
        const full = /** @type {CustomEvent} */ (e).detail === true;
        (full ? SystemBars.hide() : SystemBars.show()).catch(err => console.warn(':native :system-bars', err));
    });
}

export { isNativeApp };
