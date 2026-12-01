//
// Soigneur Studio as a desktop app (Electron). The window shows the same
// build as the web app (dist/), served as app://soigneur/ so it stays one
// origin: requests to /api go on to the account server, whose address was
// set at build (electron/server.json, from .env SOIGNEUR_HOST) and can be
// changed with SOIGNEUR_SERVER=https://host:8443 or <userData>/server.json.
//
// Linux (AppImage) and Windows (portable .exe, zip): npm run desktop:dist /
// desktop:win. Web Bluetooth works as in Chrome; Electron has no device chooser of its
// own, so this one waits a few seconds for devices and asks.
//

const { app, BrowserWindow, protocol, net, session, dialog, shell, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

const SCHEME = 'app';
const HOST = 'soigneur';
const ROOT = path.join(__dirname, '..', 'dist');
const RES = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');

// Web Bluetooth is behind this switch on Linux
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
app.setName('Soigneur Studio');

protocol.registerSchemesAsPrivileged([
    {scheme: SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true}},
]);

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch(_) { return null; }
}

function serverOrigin() {
    const raw = process.env.SOIGNEUR_SERVER
        ?? readJson(path.join(app.getPath('userData'), 'server.json'))?.origin
        ?? readJson(path.join(__dirname, 'server.json'))?.origin
        ?? '';
    try { return raw ? new URL(raw).origin : ''; } catch(_) { return ''; }
}

// the account server's certificate comes from its own (Caddy) root: trusted
// for that server only, when the root is bundled (soigneur-root.crt)
function bundledRoot() {
    for(const file of [path.join(RES, 'soigneur-root.crt'), path.join(__dirname, '..', 'soigneur-root.crt')]) {
        try { return new crypto.X509Certificate(fs.readFileSync(file)); } catch(_) { /* next */ }
    }
    return null;
}

// the chain the server sent (leaf, intermediate…) signed link by link, its
// last certificate by the bundled root, each valid today, the leaf for `host`
function chainsTo(cert, root, host) {
    const chain = [];
    for(let c = cert; c && chain.length < 5; c = c.issuerCert) {
        try { chain.push(new crypto.X509Certificate(c.data)); } catch(_) { return false; }
    }
    if(!chain.length || !(chain[0].checkHost(host) || chain[0].checkIP(host))) return false;
    const now = Date.now();
    for(const c of chain) if(Date.parse(c.validFrom) > now || Date.parse(c.validTo) < now) return false;
    for(let i = 0; i < chain.length - 1; i++) if(!chain[i].verify(chain[i + 1].publicKey)) return false;
    const last = chain[chain.length - 1];
    return last.fingerprint256 === root.fingerprint256 || last.verify(root.publicKey);
}

// the server in use; Settings > Server changes it (server:set)
let origin = '';

function trustServer() {
    const root = bundledRoot();
    session.defaultSession.setCertificateVerifyProc((req, done) => {
        if(req.verificationResult === 'net::OK') return done(0);
        const host = origin ? new URL(origin).hostname : null;
        if(req.hostname !== host || !root) return done(-3);   // the browser's own verdict
        done(chainsTo(req.certificate, root, host) ? 0 : -2);
    });
}

// "192.168.1.20:8443" -> "https://192.168.1.20:8443"; "" -> ""; else throws
function normalizeOrigin(text) {
    const t = String(text ?? '').trim().replace(/\/+$/, '');
    if(!t) return '';
    const url = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
    if(!/^https?:$/.test(url.protocol)) throw new Error('Use an http(s) address.');
    return url.origin;
}

// only the app's own page may read or change the server
const fromApp = e => String(e.senderFrame?.url ?? '').startsWith(`${SCHEME}://${HOST}/`);

function serverSetting() {
    ipcMain.handle('server:get', e => (fromApp(e) ? origin : null));
    ipcMain.handle('server:set', (e, text) => {
        if(!fromApp(e)) throw new Error('Not allowed.');
        const next = normalizeOrigin(text);
        const file = path.join(app.getPath('userData'), 'server.json');
        // empty: back to the one the app was built with
        if(next) fs.writeFileSync(file, JSON.stringify({origin: next}, null, 2) + '\n');
        else fs.rmSync(file, {force: true});
        origin = serverOrigin();
        return origin;
    });
}

const HOP = new Set(['origin', 'referer', 'host', 'connection', 'content-length']);

function serve() {
    protocol.handle(SCHEME, async req => {
        const url = new URL(req.url);
        if(url.pathname === '/api' || url.pathname.startsWith('/api/')) {
            if(!origin) return new Response(JSON.stringify({error: 'No account server set.'}), {status: 502, headers: {'content-type': 'application/json'}});
            const headers = new Headers();
            for(const [k, v] of req.headers) if(!HOP.has(k.toLowerCase())) headers.set(k, v);
            const hasBody = !['GET', 'HEAD'].includes(req.method);
            try {
                return await net.fetch(`${origin}${url.pathname}${url.search}`, {
                    method: req.method, headers, body: hasBody ? req.body : undefined, ...(hasBody ? {duplex: 'half'} : {}),
                    bypassCustomProtocolHandlers: true,
                });
            } catch(e) {
                return new Response(JSON.stringify({error: 'The account server cannot be reached.'}), {status: 502, headers: {'content-type': 'application/json'}});
            }
        }
        // the app's own files; anything else is the app (it routes by hash)
        const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
        const inside = file.startsWith(ROOT + path.sep);
        const target = inside && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(ROOT, 'index.html');
        return net.fetch(pathToFileURL(target).toString());
    });
}

// --- Bluetooth: wait for devices, then ask ------------------------------------

const SCAN_MS = 10000, SETTLE_MS = 2500;

function bluetoothChooser(win) {
    let pending = null;
    win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
        event.preventDefault();
        if(!pending) {
            pending = {callback, devices: [], first: null};
            pending.timeout = setTimeout(() => choose(), SCAN_MS);
        }
        pending.callback = callback;
        pending.devices = devices;
        if(devices.length && !pending.first) {
            pending.first = Date.now();
            clearTimeout(pending.timeout);
            pending.timeout = setTimeout(() => choose(), SETTLE_MS);
        }
    });
    async function choose() {
        const p = pending;
        pending = null;
        if(!p) return;
        const list = p.devices.slice(0, 8);
        if(process.env.SOIGNEUR_SMOKE) {
            console.log(`smoke: bluetooth found ${JSON.stringify(list.map(d => d.deviceName || d.deviceId))}`);
            p.callback('');
            return;
        }
        if(!list.length) {
            p.callback('');
            dialog.showMessageBox(win, {type: 'info', message: 'No Bluetooth devices found', detail: 'Wake the device (pedal, or put the strap on) and check that Bluetooth is on, then try again.'});
            return;
        }
        const {response} = await dialog.showMessageBox(win, {
            type: 'question', message: 'Connect to which device?',
            buttons: [...list.map(d => d.deviceName || d.deviceId), 'Cancel'], cancelId: list.length, defaultId: 0, noLink: true,
        });
        p.callback(response < list.length ? list[response].deviceId : '');
    }
}

// --- window -----------------------------------------------------------------------

const STATE = () => path.join(app.getPath('userData'), 'window.json');

function createWindow() {
    const saved = readJson(STATE()) ?? {};
    const win = new BrowserWindow({
        width: saved.width ?? 1280, height: saved.height ?? 860, x: saved.x, y: saved.y,
        minWidth: 360, minHeight: 560,
        title: 'Soigneur Studio',
        icon: path.join(__dirname, 'icon.png'),
        backgroundColor: '#111111',
        autoHideMenuBar: true,
        webPreferences: {contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs')},
    });
    if(saved.maximized) win.maximize();
    const keep = () => {
        try { fs.writeFileSync(STATE(), JSON.stringify({...win.getNormalBounds(), maximized: win.isMaximized()})); } catch(_) {}
    };
    win.on('close', keep);
    bluetoothChooser(win);
    // links out of the app open in the browser
    win.webContents.setWindowOpenHandler(({url}) => {
        if(/^https?:/.test(url)) shell.openExternal(url);
        return {action: 'deny'};
    });
    win.webContents.on('will-navigate', (e, url) => {
        if(!url.startsWith(`${SCHEME}://${HOST}/`)) { e.preventDefault(); if(/^https?:/.test(url)) shell.openExternal(url); }
    });
    win.loadURL(`${SCHEME}://${HOST}/`);
    return win;
}

if(!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        const [win] = BrowserWindow.getAllWindows();
        if(win) { if(win.isMinimized()) win.restore(); win.focus(); }
    });
    app.whenReady().then(() => {
        origin = serverOrigin();
        trustServer();
        serverSetting();
        serve();
        const win = createWindow();
        // SOIGNEUR_SMOKE=1: load, ask the account server through /api, print, quit (a build check)
        if(process.env.SOIGNEUR_SMOKE) {
            win.hide();
            win.webContents.once('did-finish-load', async () => {
                const out = await win.webContents.executeJavaScript(`(async () => {
                    const api = await fetch('/api/setup').then(r => r.status + ' ' + r.headers.get('content-type')).catch(e => 'error ' + e.message);
                    // a POST with a body: a wrong login is refused, not lost on the way
                    const post = await fetch('/api/auth/login', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email: 'smoke@invalid', password: 'x'})})
                        .then(async r => r.status + ' ' + (await r.text()).slice(0, 60)).catch(e => 'error ' + e.message);
                    return {api, post, title: document.title, app: !!document.querySelector('body > *'), bluetooth: 'bluetooth' in navigator, server: await window.soigneurDesktop?.server()};
                })()`);
                console.log(`smoke: server=${origin} ${JSON.stringify(out)}`);
                if(process.env.SOIGNEUR_SMOKE === 'bluetooth') {
                    const bt = await win.webContents.executeJavaScript(
                        `navigator.bluetooth.requestDevice({acceptAllDevices: true}).then(d => 'chose ' + d.name, e => e.name)`, true);
                    console.log(`smoke: requestDevice -> ${bt}`);
                }
                app.exit(0);
            });
        }
    });
    app.on('window-all-closed', () => app.quit());
}
