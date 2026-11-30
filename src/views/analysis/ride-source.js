//
// Where the ride page gets a ride from (replaceable in tests):
//   summary(id)       the ride's summary (calendar data), or null
//   ride(id)          {ride: readRide(...)} or {reason, message}
//   context(summary)  the rider's FTP, weight, W′, LTHR, the workout the
//                     ride followed, and every summary (for records)
//

import { db } from '../../db.js';
import { history } from '../../training/history.js';
import { readRide } from '../../training/fit-records.js';
import { thresholds } from '../../training/rider-thresholds.js';
import { session } from '../training-dashboard.js';
import { modelNow } from '../../training/rider-model-wiring.js';
import { coachView } from '../../coach/viewing.js';
import { currentModel } from '../../training/rider-model.js';
import { countable } from '../../training/merge.js';
import { mergeThresholds } from '../../training/load-sources.js';
import { today } from '../../training/dates.js';

// a shared athlete's ride (sharing), read from the account server
const athleteSource = {
    async summary(src, id) {
        return (await src.summaries()).find(s => s.id === id) ?? null;
    },
    async context(src, summary) {
        const [p, entries, all] = await Promise.all([src.profile(), src.planEntries().catch(() => []), src.summaries()]);
        const planned = (entries.find(e => e.rideId && e.rideId === summary?.id) ??
                         entries.find(e => summary?.workoutId && e.day === summary.day && e.workout?.id === summary.workoutId))?.workout ?? null;
        const model = currentModel({summaries: countable(all), today: today(), ftp: p.ftp, typedWprime: p.wprime,
                                    settings: {mode: 'ask', use: null, table: 'men'}});
        const eff = model.effective;
        const th = mergeThresholds(p.hrThresholds, null);
        return {
            ftp: p.ftp, weight: p.weight, wprime: eff.wprime, cp: eff.source === 'model' ? eff.cp : null, wbalSource: eff.source,
            lthr: (/run/.test(summary?.sport ?? '') ? th.running : th.cycling) ?? null,
            workout: planned,
            summaries: all,
        };
    },
};

const rideSource = {
    async summary(id) {
        const src = coachView.source();
        if(src) return athleteSource.summary(src, id);
        return (await history.summaries()).find(s => s.id === id) ?? null;
    },
    async ride(id) {
        const src = coachView.source();
        const out = src ? await src.rideFile(id) : await history.rideFile(id);
        if(!out.view) return out;
        const ride = readRide(out.view);
        return ride.samples.length ? {ride} : {reason: 'unreadable', message: 'The ride\'s file holds no samples.'};
    },
    async context(summary) {
        const src = coachView.source();
        if(src) return athleteSource.context(src, summary);
        const entries = await history.planEntries().catch(() => []);
        // the plan entry the ride is linked to, else one that day with the ride's workout
        const planned = (entries.find(e => e.rideId && e.rideId === summary?.id) ??
                         entries.find(e => summary?.workoutId && e.day === summary.day && e.workout?.id === summary.workoutId))?.workout ?? null;
        const own = summary?.workoutId ? (db.workouts ?? []).find(w => w.id === summary.workoutId) : null;
        // W′bal with the CP and W′ in use now (the rider model's, or FTP and the typed W′)
        const model = await modelNow().catch(() => null);
        const eff = model?.effective ?? {cp: db.ftp, wprime: session.wprime, source: 'settings'};
        return {
            ftp: db.ftp, weight: db.weight, wprime: eff.wprime, cp: eff.source === 'model' ? eff.cp : null, wbalSource: eff.source,
            // a run's heart-rate zones from the running threshold
            lthr: (/run/.test(summary?.sport ?? '') ? thresholds.effective().running : thresholds.effective().cycling) ?? null,
            workout: planned ?? own ?? null,
            summaries: await history.summaries(),
        };
    },
};

export { rideSource };
