/**
 * @jest-environment jsdom
 */
// Settings -> Server: the Android app's account server address.

let mockNative = true;
let mockDesktop = false;
jest.mock('../../src/platform/index.js', () => ({platform: {get android() { return mockNative && !mockDesktop; }, get desktop() { return mockDesktop; }, get native() { return mockNative; }}}));

const { api, normalizeOrigin, serverOrigin, setServerOrigin } = require('../../src/account/api.js');
require('../../src/views/server-address.js');

const flush = () => new Promise(r => setTimeout(r, 0));

function mount() {
    document.body.innerHTML = `<section class="settings__server" hidden><server-address></server-address></section>`;
    return document.querySelector('server-address');
}

beforeEach(() => { localStorage.clear(); mockNative = true; mockDesktop = false; delete globalThis.soigneurDesktop; jest.restoreAllMocks(); });

describe('server address', () => {
    test('an address without a scheme becomes https', () => {
        expect(normalizeOrigin('192.168.1.20:8443')).toBe('https://192.168.1.20:8443');
        expect(normalizeOrigin(' https://soigneur.example/ ')).toBe('https://soigneur.example');
        expect(normalizeOrigin('')).toBe('');
        expect(() => normalizeOrigin('ftp://x')).toThrow();
    });

    test('saved on the phone; empty goes back to the default', () => {
        expect(setServerOrigin('10.0.0.5:8443')).toBe('https://10.0.0.5:8443');
        expect(serverOrigin()).toBe('https://10.0.0.5:8443');
        setServerOrigin('');
        expect(serverOrigin()).toBe('');
    });

    test('the app shows the section, saves, and checks the server', async () => {
        const probe = jest.spyOn(api, 'probe').mockResolvedValue({available: true});
        const el = mount();
        expect(el.closest('section').hidden).toBe(false);
        const changed = jest.fn();
        window.addEventListener('account:server-changed', changed);
        el.querySelector('input').value = '192.168.1.30:8443';
        el.querySelector('form').dispatchEvent(new Event('submit', {cancelable: true}));
        await flush();
        expect(localStorage.getItem('soigneur:server-origin')).toBe('https://192.168.1.30:8443');
        expect(changed).toHaveBeenCalled();
        expect(probe).toHaveBeenCalledWith(true);
        expect(el.textContent).toMatch(/Connected/);
    });

    test('the desktop app: the address lives in its main process (preload bridge)', async () => {
        mockDesktop = true;
        const saved = [];
        globalThis.soigneurDesktop = {server: async () => 'https://192.168.1.116:8443', setServer: async v => { saved.push(v); return 'https://10.0.0.5:8443'; }};
        jest.spyOn(api, 'probe').mockResolvedValue({available: true});
        const el = mount();
        await flush();
        expect(el.closest('section').hidden).toBe(false);
        expect(el.querySelector('input').value).toBe('https://192.168.1.116:8443');
        el.querySelector('input').value = '10.0.0.5:8443';
        el.querySelector('form').dispatchEvent(new Event('submit', {cancelable: true}));
        await flush();
        expect(saved).toEqual(['10.0.0.5:8443']);
        expect(el.querySelector('input').value).toBe('https://10.0.0.5:8443');
        expect(localStorage.getItem('soigneur:server-origin')).toBeNull();   // not the Android place
    });

    test('a browser does not show it', () => {
        mockNative = false;
        const el = mount();
        expect(el.closest('section').hidden).toBe(true);
        expect(el.innerHTML).toBe('');
    });
});
