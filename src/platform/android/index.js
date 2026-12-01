// @ts-check
//
// The Android patch (Capacitor), loaded by src/platform/index.js only in the
// app. Bluetooth goes through the native plugin, GPS too (kept going in the
// background), the screen stays on (the WebView may have no Screen Wake
// Lock), and full screen hides the system bars and steps around the camera
// hole.
//

import { SystemBars } from '@capacitor/core';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { installNativeBluetooth } from './bluetooth.js';
import { installNativeGeolocation } from './gps.js';
import { startCutout } from './cutout.js';

if(installNativeBluetooth()) {
    installNativeGeolocation();
    startCutout();
    KeepAwake.keepAwake().catch(e => console.warn(':native :keep-awake', e));
    // Full screen hides Android's status and navigation bars too (a swipe from the edge shows them for a moment)
    window.addEventListener('app:fullscreen', e => {
        const full = /** @type {CustomEvent} */ (e).detail === true;
        (full ? SystemBars.hide() : SystemBars.show()).catch(err => console.warn(':native :system-bars', err));
    });
}
