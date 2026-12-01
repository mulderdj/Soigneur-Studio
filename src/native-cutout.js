// @ts-check
//
// The Android app in full screen: the ride header moves up into the band the
// status bar left, and steps aside only for the camera hole itself. The
// native Cutout plugin (android/.../CutoutPlugin.java) says where the hole is;
// this sets --notch-left / --notch-right on <html> (see ride.css).
//

import { registerPlugin } from '@capacitor/core';

/** @type {any} */
const Cutout = registerPlugin('Cutout');

const MARGIN = 8;   // px of air beside the hole

/**
 * How far the header keeps from the left and right edge for a camera hole at
 * the top of a portrait screen; a hole in the middle needs nothing (the
 * header's middle is empty), and in landscape the page's safe-area padding
 * already keeps clear of it.
 *
 * @param {{rects: {left: number, top: number, right: number, bottom: number}[], width: number, height: number}} c
 * @returns {{left: number, right: number}}
 */
function notchSides({rects = [], width = 0, height = 0} = /** @type {any} */ ({})) {
    const sides = {left: 0, right: 0};
    if(!(width > 0) || height <= width) return sides;
    for(const r of rects) {
        const atTop = r.top <= 1 && r.bottom < height * 0.15;
        if(!atTop) continue;
        const mid = (r.left + r.right) / 2;
        if(mid < width * 0.4) sides.left = Math.max(sides.left, Math.ceil(r.right + MARGIN));
        else if(mid > width * 0.6) sides.right = Math.max(sides.right, Math.ceil(width - r.left + MARGIN));
    }
    return sides;
}

async function applyCutout(root = document.documentElement) {
    try {
        const sides = notchSides(await Cutout.get());
        root.style.setProperty('--notch-left', `${sides.left}px`);
        root.style.setProperty('--notch-right', `${sides.right}px`);
    } catch(e) {
        console.warn(':native :cutout', e);
    }
}

function startCutout() {
    document.documentElement.classList.add('is-native-app');
    applyCutout();
    window.addEventListener('resize', () => applyCutout());   // turning the phone moves the hole
    window.addEventListener('app:fullscreen', () => applyCutout());
}

export { notchSides, applyCutout, startCutout };
