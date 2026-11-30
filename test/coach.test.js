/**
 * @jest-environment jsdom
 */
import { createAthleteSource } from '../src/coach/athlete-source.js';
import { SUMMARY_VERSION } from '../src/training/summary.js';

function fakeApi(routes) {
    const calls = [];
    return {
        calls,
        get: jest.fn(async (path, opts) => {
            calls.push([path, opts]);
            const key = Object.keys(routes).find(k => path.startsWith(k));
            if(!key) throw Object.assign(new Error('Not found.'), {status: 404});
            return routes[key];
        }),
        raw: jest.fn(async (path, opts) => {
            calls.push([path, opts]);
            throw Object.assign(new Error('refused'), {status: 403});
        }),
    };
}

const ride = (id, day, tss) => ({version: SUMMARY_VERSION, id, day, start: Date.parse(`${day}T08:00:00Z`), name: id, duration: 3600, tss, sport: 'cycling'});

describe('a shared athlete as a data source', () => {
    const routes = {
        '/me/profile': {data: {ftp: 280, weight: 70}},
        '/me/activities': {activities: [{id: 'a1', training: ride('a1', '2026-11-20', 80)}]},
        '/me/external-rides': {rides: [ride('x1', '2026-11-22', 50)]},
        '/me/ride-ratings': {ratings: {}},
        '/me/hidden-rides': {ids: ['x1']},
        '/me/plan': {entries: [
            {id: 'p2', updatedAt: 2, deleted: false, data: {day: '2026-12-02', workout: {meta: {name: 'B'}}, plannedBy: {id: 'c', name: 'Anna'}}},
            {id: 'p1', updatedAt: 1, deleted: false, data: {day: '2026-12-01', workout: {meta: {name: 'A'}}}},
            {id: 'gone', updatedAt: 3, deleted: true, data: null},
        ]},
        '/me/wellness': {days: [{day: '2026-11-20', hrv: 60}]},
        '/me/thresholds': {garmin: null},
    };

    test('every read goes out with the athlete id', async () => {
        const api = fakeApi(routes);
        const src = createAthleteSource({api, athlete: {id: 'ath-1'}});
        await Promise.all([src.profile(), src.summaries(), src.planEntries()]);
        expect(api.calls.length).toBeGreaterThan(0);
        for(const [, opts] of api.calls) expect(opts).toEqual({athlete: 'ath-1'});
    });

    test('profile, summaries (merged, hidden marked), plan sorted without deletions', async () => {
        const src = createAthleteSource({api: fakeApi(routes), athlete: {id: 'ath-1'}});
        expect(await src.profile()).toMatchObject({ftp: 280, weight: 70, wprime: 20000});
        const s = await src.summaries();
        expect(s.map(r => r.id).sort()).toEqual(['a1', 'x1']);
        expect(s.find(r => r.id === 'x1').hidden).toBe(true);
        const plan = await src.planEntries();
        expect(plan.map(e => e.id)).toEqual(['p1', 'p2']);
        expect(plan[1].plannedBy.name).toBe('Anna');
    });

    test('health data only with the health permission', async () => {
        const api = fakeApi(routes);
        expect(await createAthleteSource({api, athlete: {id: 'a'}}).wellnessDays()).toEqual([]);
        expect(api.calls.some(([p]) => p.startsWith('/me/wellness'))).toBe(false);
        expect(await createAthleteSource({api, athlete: {id: 'a'}, health: true}).wellnessDays()).toHaveLength(1);
    });

    test('a refused ride file comes back as a reason, not an exception', async () => {
        const out = await createAthleteSource({api: fakeApi(routes), athlete: {id: 'a'}}).rideFile('a1');
        expect(out).toMatchObject({reason: 'refused'});
    });
});
