/**
 * @jest-environment jsdom
 */
import { xf } from '../src/functions.js';
import {
    spinDownEvery,
    nextSpinDownSetting,
    formatSpinDownSetting,
    formatSpinDownStatus,
    spinDownReminder,
    startSpinDown,
} from '../src/spin-down.js';

describe('spin-down reminder', () => {
    test('settings: default 10, cycles through the steps, off at 0', () => {
        expect(spinDownEvery({})).toBe(10);
        expect(spinDownEvery({spinDownEvery: 0})).toBe(0);
        expect(spinDownEvery({spinDownEvery: 7})).toBe(10);
        expect(nextSpinDownSetting(10)).toBe(15);
        expect(nextSpinDownSetting(30)).toBe(0);
        expect(formatSpinDownSetting(0)).toBe('Off');
        expect(formatSpinDownSetting(10)).toBe('Every 10 rides');
        expect(formatSpinDownStatus({spinDownAt: '2026-11-01', spinDownRides: 1})).toMatch(/^1 ride since .*1/);
        expect(formatSpinDownStatus({spinDownAt: '2026-11-01', spinDownRides: 0})).toMatch(/^0 rides since /);
        expect(formatSpinDownStatus({})).toBe('Not marked');
    });

    test('reminder is due once the ride count reaches the threshold', () => {
        expect(spinDownReminder({spinDownRides: 9})).toBeNull();
        expect(spinDownReminder({spinDownRides: 10})).toMatch(/10 rides since your last spin-down/);
        expect(spinDownReminder({spinDownRides: 50, spinDownEvery: 0})).toBeNull();
    });

    function setup(sources) {
        const toasts = [];
        const patches = [];
        const svc = startSpinDown({xf});
        const unsubs = [
            xf.sub('ui:toast', t => toasts.push(t)),
            xf.sub('sources', p => patches.push(p)),
        ];
        xf.dispatch('db:sources', {sources});
        return {toasts, patches, stop: () => { svc.stop(); }};
    }

    test('counts saved rides of 10+ minutes with the trainer connected', () => {
        const {patches, stop} = setup({spinDownRides: 3});
        try {
            xf.dispatch('ble:controllable:connected');
            xf.dispatch('db:elapsed', {elapsed: 1800});
            xf.dispatch('activity:save:success');
            expect(patches.at(-1)).toEqual({spinDownRides: 4});

            // short ride: not counted
            patches.length = 0;
            xf.dispatch('db:elapsed', {elapsed: 300});
            xf.dispatch('activity:save:success');
            expect(patches).toEqual([]);

            // no trainer during the ride: not counted
            xf.dispatch('ble:controllable:disconnected');
            xf.dispatch('activity:save:success'); // ends the ride that had the trainer
            patches.length = 0;
            xf.dispatch('db:elapsed', {elapsed: 1800});
            xf.dispatch('activity:save:success');
            expect(patches).toEqual([]);
        } finally { stop(); }
    });

    test('reminds once per trainer connection when due', () => {
        const {toasts, stop} = setup({spinDownRides: 12, spinDownEvery: 10});
        try {
            xf.dispatch('ble:controllable:connected');
            xf.dispatch('ble:controllable:connected');
            expect(toasts).toHaveLength(1);
            expect(toasts[0]).toMatchObject({tone: 'warn'});
            expect(toasts[0].text).toMatch(/12 rides/);
            xf.dispatch('ble:controllable:disconnected');
            xf.dispatch('ant:controllable:connected');
            expect(toasts).toHaveLength(2);
        } finally { stop(); }
    });

    test('Spin-down done resets the count and records the day', () => {
        const {patches, stop} = setup({spinDownRides: 12});
        try {
            xf.dispatch('ui:spinDownDone');
            expect(patches.at(-1)).toMatchObject({spinDownRides: 0});
            expect(patches.at(-1).spinDownAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        } finally { stop(); }
    });
});
