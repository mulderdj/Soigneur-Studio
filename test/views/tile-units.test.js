/**
 * @jest-environment jsdom
 */
import { xf } from '../../src/functions.js';
import { applyUnits } from '../../src/views/tile-units.js';

test('speed and distance labels follow the measurement setting', () => {
    document.body.innerHTML = '<div id="data-tile--speed"><h2 class="tile__label">Speed</h2></div><div id="data-tile--distance"><h2 class="tile__label">Distance</h2></div>';
    const unit = id => document.querySelector(`#data-tile--${id} .tile__label`).dataset.unit;
    applyUnits('metric');
    expect([unit('speed'), unit('distance')]).toEqual(['km/h', 'km']);
    xf.dispatch('db:measurement', {measurement: 'imperial'});
    expect([unit('speed'), unit('distance')]).toEqual(['mph', 'mi']);
});
