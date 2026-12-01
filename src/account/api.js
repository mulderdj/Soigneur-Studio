// @ts-check
//
// Client for the self-hosted account server (server/app.js), served on the
// same origin under /api. The Android app carries its own files, so there
// the server's address comes from the build (SOIGNEUR_API_ORIGIN, e.g.
// https://192.168.1.116:8443).
//

import { riders } from '../riders.js';

class ApiError extends Error {
    constructor(status, message, reason = null) {
        super(message);
        this.status = status;
        this.reason = reason;      // the server's machine-readable reason, where it gives one
    }
}

// @ts-ignore: set by vite.config.mjs
const ORIGIN = String(typeof __SOIGNEUR_API_ORIGIN__ === 'string' ? __SOIGNEUR_API_ORIGIN__ : '').replace(/\/+$/, '');

const PROBE_TIMEOUT_MS = 8000;   // a server that does not answer is "offline", not a hang

let availability; // Promise<{available, needsSetup, signup}> or {available: false, offline: true}

// is an account server behind /api? (no server -> 404/502 from the static host)
function probe(force = false) {
    if(availability && !force) return availability;
    availability = (async () => {
        if(navigator.onLine === false) return {available: false, offline: true};
        try {
            const res = await Promise.race([
                fetch(`${ORIGIN}/api/setup`, {headers: {Accept: 'application/json'}}),
                new Promise((_, fail) => setTimeout(() => fail(new Error('timeout')), PROBE_TIMEOUT_MS)),
            ]);
            if(!res.ok || !String(res.headers.get('content-type')).includes('json')) return {available: false};
            const s = await res.json();
            return {available: true, needsSetup: !!s.needsSetup, signup: !!s.signup};
        } catch(e) {
            return {available: false, offline: true};   // no answer at all: not reachable now, not "no server"
        }
    })();
    // an unreachable server is asked again next time
    availability.then(s => { if(s.offline) availability = null; });
    return availability;
}

function tokenOf(rider = riders.current()) {
    return rider?.account?.token;
}

/**
 * @param {string} method
 * @param {string} path
 * @param {{body?: any, token?: string, raw?: boolean, athlete?: string}} [opts]
 *   athlete: act on this athlete's training under a share (sharing)
 */
async function request(method, path, {body, token = tokenOf(), raw = false, athlete} = {}) {
    let res;
    try {
        res = await fetch(`${ORIGIN}/api${path}`, {
            method,
            headers: {
                Accept: 'application/json',
                ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
                ...(token ? {Authorization: `Bearer ${token}`} : {}),
                ...(athlete ? {'X-Soigneur-Athlete': athlete} : {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
    } catch(e) {
        throw new ApiError(0, 'The account server cannot be reached.');
    }
    if(raw && res.ok) return res;
    let data = null;
    try { data = await res.json(); } catch(e) {}
    if(!res.ok) {
        if(res.status === 401 && token) {
            window.dispatchEvent(new CustomEvent('account:signed-out', {detail: {data: data?.error}}));
        }
        throw new ApiError(res.status, data?.error ?? `Request failed (${res.status}).`, data?.reason ?? null);
    }
    return data;
}

const api = {
    probe,
    get:    (path, opts) => request('GET', path, opts),
    post:   (path, body, opts = {}) => request('POST', path, {...opts, body}),
    put:    (path, body, opts = {}) => request('PUT', path, {...opts, body}),
    patch:  (path, body, opts = {}) => request('PATCH', path, {...opts, body}),
    delete: (path, opts) => request('DELETE', path, opts),
    raw:    (path, opts = {}) => request('GET', path, {...opts, raw: true}),
};

export { api, ApiError };
