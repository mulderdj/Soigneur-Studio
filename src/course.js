// @ts-check
//
// Riding a route (a .fit, .gpx or .tcx course loaded as the workout): the
// trainer's slope follows the route's profile by the distance ridden, the
// position moves along it (course:position, for the map) and the progress is
// told (course:progress). At the end of the route the slope goes flat and
// following stops (course:finished); the ride itself goes on.
//

import { xf, exists, first } from './functions.js';
import { ControlMode } from './ble/enums.js';

/**
 * @param {Array<{distance: number}>} pts sorted by distance
 * @param {number} d
 * @param {number} from an index at or before d (it only moves forward)
 */
function indexAt(pts, d, from = 0) {
    let i = Math.max(0, Math.min(from, pts.length - 1));
    if((pts[i]?.distance ?? 0) > d) i = 0;
    while(i < pts.length - 1 && pts[i + 1].distance <= d) i += 1;
    return i;
}

/** the point at distance d along the route, between its two neighbours */
function positionAt(pts, d, i) {
    const a = pts[i], b = pts[i + 1];
    if(!b || !(b.distance > a.distance)) return {position_lat: a.position_lat, position_long: a.position_long, altitude: a.y};
    const t = Math.max(0, Math.min(1, (d - a.distance) / (b.distance - a.distance)));
    const mix = (x, y) => (Number.isFinite(x) && Number.isFinite(y) ? x + (y - x) * t : x);
    return {position_lat: mix(a.position_lat, b.position_lat), position_long: mix(a.position_long, b.position_long), altitude: mix(a.y, b.y)};
}

function createCourseFollower() {
    const abortController = new AbortController();
    const signal = { signal: abortController.signal };

    let active = false;
    let finished = false;
    let totalDistance = 0;
    let segmentIndex = -1;
    let pointCursor = 0;
    /** @type {any} */
    let currentCourse = undefined;

    function hasCoursePoints() {
        return Array.isArray(currentCourse?.points) && currentCourse.points.length > 1;
    }

    function segments() {
        const s = currentCourse?.pointsSimplified;
        return Array.isArray(s) && s.length ? s : currentCourse?.points ?? [];
    }

    function setSegment(idx) {
        if(idx === segmentIndex) return;
        segmentIndex = idx;
        xf.dispatch('course:index', idx);
        xf.dispatch('ui:slope-target-set', segments()[idx]?.slope ?? 0);
    }

    function finish() {
        active = false;
        finished = true;
        xf.dispatch('ui:slope-target-set', 0);
        xf.dispatch('course:progress', {distance: totalDistance, total: totalDistance, left: 0});
        xf.dispatch('course:finished', {distance: totalDistance});
    }

    function onDistance(rawDistance) {
        if (!active || !hasCoursePoints() || !(totalDistance > 0)) return;
        const d = Number(rawDistance);
        if (!Number.isFinite(d) || d < 0) return;
        if (d >= totalDistance) { finish(); return; }

        const pts = currentCourse.points;
        pointCursor = indexAt(pts, d, pointCursor);
        xf.dispatch('course:position', {...positionAt(pts, d, pointCursor), distance: d});
        setSegment(indexAt(segments(), d, Math.max(0, segmentIndex)));
        xf.dispatch('course:progress', {distance: d, total: totalDistance, left: totalDistance - d});
    }

    function onWorkout(workout) {
        currentCourse = workout;
        active = false;
        finished = false;
        segmentIndex = -1;
        pointCursor = 0;
        totalDistance = hasCoursePoints() ? (currentCourse.meta?.distance ?? 0) : 0;

        if (hasCoursePoints()) {
            const startPoint = first(currentCourse.points);
            if (exists(startPoint?.y)) {
                xf.dispatch('altitude', startPoint.y);
            }
        }
    }

    function start() {
        if (active || finished || !hasCoursePoints() || !(totalDistance > 0)) return;
        active = true;
        segmentIndex = -1;
        setSegment(0);
        xf.dispatch('ui:mode-set', ControlMode.sim);
        xf.dispatch('course:progress', {distance: 0, total: totalDistance, left: totalDistance});
    }

    function onWatchStart() {
        if (hasCoursePoints()) start();
    }

    // a new ride can follow the route again
    function onStopped() {
        active = false;
        finished = false;
        segmentIndex = -1;
        pointCursor = 0;
    }

    xf.sub('db:distance', onDistance, signal);
    xf.sub('db:workout', onWorkout, signal);
    xf.sub('ui:workoutStart', onWatchStart, signal);
    xf.sub('ui:watchStart', onWatchStart, signal);
    xf.sub('watch:stopped', onStopped, signal);

    return Object.freeze({
        start,
        stop: () => abortController.abort(),
    });
}

const course = createCourseFollower();

export { course, createCourseFollower, indexAt, positionAt };
