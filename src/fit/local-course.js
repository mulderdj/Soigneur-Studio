// @ts-check
//
// A .fit course read for the indoor elevation simulation (src/course.js) and
// route previews: localCourse.decode(view, fileName) gives
//   meta              {name, author, category, description, distance}
//   points            one per course record: x (horizontal metres from the
//                     start), y (altitude), r (distance to the next point),
//                     slope (% to the next point), distance, position_lat/long
//   pointsSimplified  the profile thinned out (Douglas–Peucker, 0.5 m), with
//                     r and slope between its own points
//

import { decodeFit } from './decoder.js';
import { g } from '../views/graph.js';

/** @typedef {{x: number, y: number, r: number, slope: number, distance: number, position_lat?: number, position_long?: number}} CoursePoint */

const grade = (rise, horizontal) => (horizontal > 0 ? (rise / horizontal) * 100 : 0);

// the course's name: its course message, else the file's name, tidied
function courseName(messages, fileName) {
    const fromFile = messages.find(m => m.name === 'course')?.fields?.name;
    const raw = typeof fromFile === 'string' && fromFile.trim() ? fromFile : (fileName || 'Course');
    const tidy = String(raw).replace(/\.fit$/i, '').replace(/[_-]+/g, ' ').trim();
    return tidy || 'Course';
}

/** @param {Record<string, any>} f */
const altitudeOf = f => [f.altitude, f.enhanced_altitude].find(Number.isFinite);

/**
 * The profile along the course: altitudes filled forward (and backward for
 * the first ones), horizontal position from the distance along the road.
 * @param {Array<Record<string, any>>} records
 * @returns {CoursePoint[]}
 */
function profile(records) {
    const firstKnown = records.map(altitudeOf).find(a => a !== undefined) ?? 0;
    let lastAlt = firstKnown;
    const alts = records.map(f => (lastAlt = altitudeOf(f) ?? lastAlt));
    const out = [];
    let horizontal = 0;
    records.forEach((f, i) => {
        const here = {d: f.distance, alt: alts[i]};
        const next = i + 1 < records.length ? {d: records[i + 1].distance, alt: alts[i + 1]} : here;
        const along = next.d - here.d;              // along the road
        const rise = next.alt - here.alt;
        const across = along === 0 ? 0 : Math.sqrt(Math.abs(along * along - rise * rise)); // over the ground
        out.push({x: horizontal, y: here.alt, r: along, slope: grade(rise, across), distance: here.d,
                  position_lat: f.position_lat, position_long: f.position_long});
        horizontal += across;
    });
    return out;
}

/** @param {CoursePoint[]} points */
function thinned(points) {
    const kept = /** @type {CoursePoint[]} */ (g.simplify(points, 0.5, true));
    return kept.map((p, i) => {
        const q = kept[i + 1] ?? p;
        const dx = q.x - p.x, dy = q.y - p.y;
        return {...p, r: Math.hypot(dx, dy), slope: grade(dy, dx)};
    });
}

/**
 * @param {ArrayBuffer | ArrayBufferView} view
 * @param {string} [fileName]
 */
function decode(view, fileName = '') {
    const messages = decodeFit(view);
    const records = messages.filter(m => m.name === 'record' && Number.isFinite(m.fields?.distance)).map(m => m.fields);
    const points = profile(records);
    return {
        meta: {
            name: courseName(messages, fileName),
            author: 'n/a',
            category: 'Course',
            description: '',
            distance: records.length ? records[records.length - 1].distance : 0,
        },
        points,
        pointsSimplified: thinned(points),
    };
}

const localCourse = Object.freeze({decode});

export { localCourse };
