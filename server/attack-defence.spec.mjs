import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createApp } = require('./app.js');

const PW = 'ride-the-col-42';

async function start(options = {}) {
    const lines = [];
    const log = {log() {}, warn: m => lines.push(m)};
    const app = createApp({log, ...options});
    await new Promise(r => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    const call = async (method, p, {token, body} = {}) => {
        const res = await fetch(base + p, {
            method,
            headers: {...(body ? {'content-type': 'application/json'} : {}), ...(token ? {authorization: `Bearer ${token}`} : {})},
            body: body ? JSON.stringify(body) : undefined,
        });
        let json = null; try { json = await res.json(); } catch(e) {}
        return {status: res.status, json};
    };
    return {app, call, lines, stop: () => app.close()};
}

test('failed sign-ins: a line per attempt, and the block survives a restart', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soigneur-defence-'));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
    const dbPath = path.join(dir, 'soigneur.db');

    const a = await start({dbPath});
    await a.call('POST', '/api/auth/register', {body: {username: 'dj', password: PW}});
    for(let i = 0; i < 10; i++) await a.call('POST', '/api/auth/login', {body: {username: 'dj', password: 'wrong-password-x'}});
    assert.equal(a.lines.filter(l => /^soigneur: sign-in failed user=dj ip=\S+$/.test(l)).length, 10);
    assert.equal((await a.call('POST', '/api/auth/login', {body: {username: 'dj', password: PW}})).status, 429);
    assert.ok(a.lines.some(l => l.startsWith('soigneur: sign-in blocked user=dj ip=')));
    await a.stop();

    const b = await start({dbPath});
    t.after(b.stop);
    assert.equal((await b.call('POST', '/api/auth/login', {body: {username: 'dj', password: PW}})).status, 429);   // still blocked
});

test('a username with odd characters is logged safely', async (t) => {
    const {call, lines, stop} = await start();
    t.after(stop);
    await call('POST', '/api/auth/login', {body: {username: 'x\nsoigneur: sign-in failed user=admin ip=1.2.3.4', password: 'nope-nope-nope'}});
    assert.equal(lines.length, 1);
    assert.ok(!lines[0].includes('\n'));
    assert.match(lines[0], /^soigneur: sign-in failed user=\S+ ip=\S+$/);
});

test('SETUP_CODE: the first account only with the code', async (t) => {
    const {call, stop} = await start({setupCode: 'cols-and-climbs-77'});
    t.after(stop);
    assert.deepEqual((await call('GET', '/api/setup')).json, {needsSetup: true, signup: true, setupCode: true});
    const no = await call('POST', '/api/auth/register', {body: {username: 'dj', password: PW}});
    assert.equal(no.status, 403);
    assert.equal(no.json.reason, 'setup-code');
    assert.equal((await call('POST', '/api/auth/register', {body: {username: 'dj', password: PW, setupCode: 'guess'}})).status, 403);
    assert.equal((await call('POST', '/api/auth/register', {body: {username: 'dj', password: PW, setupCode: ' cols-and-climbs-77 '}})).status, 201);
    assert.deepEqual((await call('GET', '/api/setup')).json, {needsSetup: false, signup: false});
});

test('without SETUP_CODE the first sign-up works as before', async (t) => {
    const {call, stop} = await start();
    t.after(stop);
    assert.equal((await call('GET', '/api/setup')).json.setupCode, undefined);
    assert.equal((await call('POST', '/api/auth/register', {body: {username: 'dj', password: PW}})).status, 201);
});
