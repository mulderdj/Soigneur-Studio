/**
 * @jest-environment jsdom
 */
// The banner waits for the platform's patch: in the Android app, Bluetooth
// is put in place by it (src/platform/android/bluetooth.js), after the page's
// elements are already on the page.

let mockPatch = () => {};
jest.mock('../../src/platform/index.js', () => ({
    platform: {kind: 'android', native: true, android: true, desktop: false},
    startPlatform: () => Promise.resolve().then(() => mockPatch()),
}));

require('../../src/views/data-views.js');

const flush = () => new Promise(r => setTimeout(r, 0));

beforeEach(() => {
    delete navigator.bluetooth;
    Object.defineProperty(window, 'isSecureContext', {value: true, configurable: true});
});

test('no red banner when the patch brings Bluetooth after the element appears', async () => {
    mockPatch = () => Object.defineProperty(navigator, 'bluetooth', {value: {}, configurable: true});
    document.body.innerHTML = '<compatibility-check></compatibility-check>';
    await flush();
    expect(document.querySelector('#compatibility--cont')).toBeNull();
});

test('still a banner where there is no Bluetooth at all', async () => {
    mockPatch = () => {};
    document.body.innerHTML = '<compatibility-check></compatibility-check>';
    await flush();
    expect(document.querySelector('#compatibility--cont')?.dataset.kind).toBe('browser');
});
