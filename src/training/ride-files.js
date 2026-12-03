// @ts-check
//
// .fit files of Garmin and intervals.icu rides, kept on this device once
// fetched through the account server, so their ride page opens offline.
// The least recently opened go first beyond the kept count (a per-rider
// setting, 0: none).
//

import { idb } from '../storage/idb.js';
import { LocalStorageItem } from '../storage/local-storage.js';

const STORE = 'rideFiles';
const KEPT_CHOICES = [0, 25, 50, 100, 250];
const KEPT_DEFAULT = 100;

const kept = LocalStorageItem({
    key: 'rideFiles:kept',
    fallback: KEPT_DEFAULT,
    parse: raw => parseInt(raw, 10),
    encode: v => String(v),
    isValid: v => KEPT_CHOICES.includes(v),
});

function capacity() {
    const n = kept.get();
    return KEPT_CHOICES.includes(n) ? n : KEPT_DEFAULT;
}

async function all() {
    const records = await idb.getAll(STORE);
    return Array.isArray(records) ? records : [];
}

// the least recently used beyond the kept count are removed; returns how many
async function trim() {
    const cap = capacity();
    const records = (await all()).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    const drop = records.slice(cap);
    await Promise.all(drop.map(r => idb.remove(STORE, r.id).catch(() => {})));
    return drop.length;
}

// a kept file as a DataView (and marked as just used), else null
async function get(id) {
    try {
        const r = await idb.get(STORE, id);
        if(!r?.buf || typeof r.buf.byteLength !== 'number') return null;
        idb.put(STORE, {...r, at: Date.now()}).catch(() => {});
        return new DataView(r.buf);
    } catch(e) { return null; }
}

async function put(id, buf) {
    if(capacity() === 0 || !buf || typeof buf.byteLength !== 'number') return;
    try {
        await idb.put(STORE, {id, buf, bytes: buf.byteLength, at: Date.now()});
        await trim();
    } catch(e) { /* no room: the server still has it */ }
}

async function remove(id) {
    try { await idb.remove(STORE, id); } catch(e) { /* not kept */ }
}

async function setCapacity(n) {
    kept.set(n);
    return trim();
}

async function usage() {
    const records = await all();
    return {count: records.length, bytes: records.reduce((s, r) => s + (r?.bytes ?? 0), 0)};
}

const rideFiles = {STORE, choices: KEPT_CHOICES, capacity, get, put, remove, setCapacity, usage, trim};

export { rideFiles };
