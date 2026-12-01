/**
 * @jest-environment jsdom
 */
// Settings -> Server: the Android app's account server address.

let mockNative = true;
jest.mock('../../src/platform/index.js', () => ({platform: {get android() { return mockNative; }, get native() { return mockNative; }}}));

const { api, normalizeOrigin, serverOrigin, setServerOrigin } = require('../../src/account/api.js');
require('../../src/views/server-address.js');

const flush = () => new Promise(r => setTimeout(r, 0));

function mount() {
    document.body.innerHTML = `<section class="settings__server" hidden><server-address></server-address></section>`;
    return document.querySelector('server-address');
}

beforeEach(() => { localStorage.clear(); mockNative = true; jest.restoreAllMocks(); });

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

    test('a browser does not show it', () => {
        mockNative = false;
        const el = mount();
        expect(el.closest('section').hidden).toBe(true);
        expect(el.innerHTML).toBe('');
    });
});
