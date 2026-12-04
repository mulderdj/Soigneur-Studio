// @ts-check
//
// Speed and Distance tile labels carry their unit ("Speed · km/h"); the unit
// follows the Metric / Imperial setting. (Power, heart rate and cadence units are
// fixed and sit in the markup as data-unit.)
//

import { xf } from '../functions.js';

const UNITS = {
    metric:   {speed: 'km/h', distance: 'km'},
    imperial: {speed: 'mph',  distance: 'mi'},
};

/** @param {string} measurement */
function applyUnits(measurement) {
    if(typeof document === 'undefined') return;
    const u = UNITS[measurement] ?? UNITS.metric;
    document.querySelector('#data-tile--speed .tile__label')?.setAttribute('data-unit', u.speed);
    document.querySelector('#data-tile--distance .tile__label')?.setAttribute('data-unit', u.distance);
}

xf.sub('db:measurement', applyUnits);
// the markup is parsed before this runs, so show the default until the setting arrives
applyUnits('metric');

export { applyUnits, UNITS };
