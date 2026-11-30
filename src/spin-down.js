// @ts-check
//
// Spin-down reminder
//
// Wheel-on trainers (e.g. Tacx Flux) drift without a regular spin-down. This
// counts rides with a controllable trainer connected since the rider last
// marked a spin-down, and shows a reminder when the trainer connects once the
// count reaches the chosen threshold. The spin-down itself is done in the
// trainer maker's app; Soigneur only keeps count.
//
// State lives in `sources` (this device's settings):
//   spinDownEvery  rides between spin-downs (0 = off; default 10)
//   spinDownRides  rides counted since the last spin-down
//   spinDownAt     YYYY-MM-DD of the last spin-down, or null
//

import { xf as defaultXf } from './functions.js';

const SPIN_DOWN_STEPS = [0, 5, 10, 15, 20, 30];
const DEFAULT_SPIN_DOWN_EVERY = 10;
// Rides shorter than this don't count toward the spin-down interval.
const MIN_RIDE_SEC = 10 * 60;

/** @param {any} sources */
function spinDownEvery(sources) {
    const n = Number(sources?.spinDownEvery);
    return SPIN_DOWN_STEPS.includes(n) ? n : DEFAULT_SPIN_DOWN_EVERY;
}

/** @param {number} current */
function nextSpinDownSetting(current) {
    const i = SPIN_DOWN_STEPS.indexOf(current);
    return SPIN_DOWN_STEPS[(i + 1) % SPIN_DOWN_STEPS.length];
}

/** @param {number} every */
function formatSpinDownSetting(every) {
    return every > 0 ? `Every ${every} rides` : 'Off';
}

/** @param {any} sources */
function formatSpinDownStatus(sources) {
    const rides = Math.max(0, Number(sources?.spinDownRides) || 0);
    if(!sources?.spinDownAt) return rides > 0 ? `Not marked · ${rides} rides` : 'Not marked';
    const [y, m, d] = String(sources.spinDownAt).split('-').map(Number);
    const date = new Date(y, m - 1, d).toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
    return `${rides} ${rides === 1 ? 'ride' : 'rides'} since ${date}`;
}

/**
 * The reminder text when a spin-down is due, otherwise null.
 * @param {any} sources
 * @returns {string | null}
 */
function spinDownReminder(sources) {
    const every = spinDownEvery(sources);
    const rides = Math.max(0, Number(sources?.spinDownRides) || 0);
    if(every <= 0 || rides < every) return null;
    return `${rides} rides since your last spin-down — calibrate the trainer in its app before riding, then tap Spin-down done in Settings.`;
}

/** @param {Date} [date] */
function localDay(date = new Date()) {
    const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Wires the counter and the on-connect reminder to `xf`.
 * @param {{ xf?: typeof defaultXf }} [options]
 */
function startSpinDown(options = {}) {
    const bus = options.xf ?? defaultXf;
    const abortController = new AbortController();
    const signal = { signal: abortController.signal };

    /** @type {any} */
    let sources = {};
    let trainerConnected = false;
    let trainerUsedThisRide = false;
    let elapsed = 0;
    let remindedThisConnection = false;

    function remind() {
        if(remindedThisConnection) return;
        const text = spinDownReminder(sources);
        if(!text) return;
        remindedThisConnection = true;
        bus.dispatch('ui:toast', {text, tone: 'warn', duration: 10000});
    }

    function onConnected() {
        trainerConnected = true;
        trainerUsedThisRide = true;
        remind();
    }

    function onDisconnected() {
        trainerConnected = false;
        remindedThisConnection = false;
    }

    bus.sub('db:sources', s => { if(s) sources = s; }, signal);
    bus.sub('db:elapsed', x => { elapsed = Number(x) || 0; }, signal);
    bus.sub('db:watchStatus', status => {
        if(status === 'started' && trainerConnected) trainerUsedThisRide = true;
    }, signal);

    for(const p of ['ble', 'ant']) {
        bus.sub(`${p}:controllable:connected`, onConnected, signal);
        bus.sub(`${p}:controllable:disconnected`, onDisconnected, signal);
    }

    bus.sub('activity:save:success', () => {
        if(trainerUsedThisRide && elapsed >= MIN_RIDE_SEC) {
            bus.dispatch('sources', {spinDownRides: (Number(sources.spinDownRides) || 0) + 1});
        }
        trainerUsedThisRide = trainerConnected;
    }, signal);

    bus.sub('ui:spinDownDone', () => {
        bus.dispatch('sources', {spinDownRides: 0, spinDownAt: localDay()});
        bus.dispatch('ui:toast', {text: 'Spin-down marked — counting rides from today.', tone: 'good'});
    }, signal);

    return Object.freeze({ stop: () => abortController.abort() });
}

export {
    SPIN_DOWN_STEPS,
    DEFAULT_SPIN_DOWN_EVERY,
    MIN_RIDE_SEC,
    spinDownEvery,
    nextSpinDownSetting,
    formatSpinDownSetting,
    formatSpinDownStatus,
    spinDownReminder,
    localDay,
    startSpinDown,
};
