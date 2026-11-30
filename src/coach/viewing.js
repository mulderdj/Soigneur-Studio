// @ts-check
//
// Whose training the Training and ride pages show: the rider's own (null) or
// an athlete who shares theirs with this account. Dispatches
// 'coach:viewing' with {athlete, health, plan, comment} or null.
//

import { xf } from '../functions.js';
import { api } from '../account/api.js';
import { models } from '../models/models.js';
import { createAthleteSource } from './athlete-source.js';
import { createAthleteActions } from './athlete-actions.js';
import { zwo } from '../workouts/zwo.js';
import { confirmAction } from '../views/confirm.js';

/** @type {null | {share: any, source: ReturnType<typeof createAthleteSource>, actions: ReturnType<typeof createAthleteActions> | null}} */
let current = null;

/**
 * Show a shared athlete's training. `share` as GET /me/shares lists it under
 * `received` (active only).
 * @param {{id: string, athlete: {id: string, displayName: string, username: string}, health: boolean, plan: boolean, comment: boolean, status: string}} share
 */
function open(share) {
    if(!share || share.status !== 'active') return;
    const source = createAthleteSource({
        api,
        athlete: share.athlete,
        health: !!share.health,
        parseWorkout: text => models.workout.parse(text),
    });
    const actions = share.plan ? createAthleteActions({
        api, source, confirm: confirmAction,
        toZwo: workout => zwo.write(zwo.fromInterval(workout)),
    }) : null;
    current = {share, source, actions};
    xf.dispatch('coach:viewing', viewing());
}

function close() {
    if(!current) return;
    current = null;
    xf.dispatch('coach:viewing', null);
}

/** @returns {null | {athlete: any, health: boolean, plan: boolean, comment: boolean}} */
function viewing() {
    if(!current) return null;
    const {athlete, health, plan, comment} = current.share;
    return {athlete, health: !!health, plan: !!plan, comment: !!comment};
}

const source = () => current?.source ?? null;
// the plan actions under the plan permission, else null (read-only)
const actions = () => current?.actions ?? null;

// signing out ends viewing someone else (switching riders reloads the app)
xf.sub('account:signed-out', close);

export const coachView = { open, close, viewing, source, actions };
