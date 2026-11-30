// @ts-check
//
// <ride-thumb data-id="…">: one small figure on a feed card, the ride's
// route map above a line of its power (else heart rate, else speed).
// It reads the ride only once the card scrolls into view, two at a time,
// and remembers the preview for the session. Nothing to show: hidden.
//

import { rideSource } from '../analysis/ride-source.js';
import { ridePreview } from '../../training/ride-preview.js';
import '../charts/route-map.js';

const cache = new Map();          // id -> preview | null
const waiting = [];
let running = 0;
const MAX_RUNNING = 2;

async function load(id) {
    try {
        const got = await rideSource.ride(id);
        return got.ride ? ridePreview(got.ride.samples) : null;
    } catch(e) {
        return null;
    }
}

function next() {
    while(running < MAX_RUNNING && waiting.length) {
        const {id, done} = waiting.shift();
        running++;
        load(id).then(p => { cache.set(id, p); done(p); }).finally(() => { running--; next(); });
    }
}

function preview(id) {
    if(cache.has(id)) return Promise.resolve(cache.get(id));
    return new Promise(done => { waiting.push({id, done}); next(); });
}

const COLOR = {power: 'var(--accent)', heartRate: 'var(--hr, #e5484d)', speed: 'var(--good)'};
const LABEL = {power: 'Power', heartRate: 'Heart rate', speed: 'Speed'};

function plotSvg(plot) {
    const v = plot.values;
    const max = Math.max(...v, 1);
    const w = v.length - 1 || 1, h = 32;
    const pts = v.map((y, i) => `${i},${(h - (y / max) * (h - 2)).toFixed(1)}`).join(' ');
    return `<svg class="rt-plot" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${LABEL[plot.key]} over the ride">
        <polygon points="0,${h} ${pts} ${w},${h}" fill="${COLOR[plot.key]}" fill-opacity="0.18"/>
        <polyline points="${pts}" fill="none" stroke="${COLOR[plot.key]}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
    </svg>`;
}

class RideThumb extends HTMLElement {
    connectedCallback() {
        const id = this.dataset.id;
        if(!id) { this.hidden = true; return; }
        if(cache.has(id)) { this.show(cache.get(id)); return; }
        this.hidden = true;
        if(typeof IntersectionObserver !== 'function') { this.fetch(id); return; }
        this.io = new IntersectionObserver(entries => {
            if(!entries.some(e => e.isIntersecting)) return;
            this.io?.disconnect();
            this.fetch(id);
        }, {rootMargin: '200px'});
        // hidden elements never intersect: watch the card instead
        this.io.observe(this.parentElement ?? this);
    }
    disconnectedCallback() { this.io?.disconnect(); }
    async fetch(id) {
        const p = await preview(id);
        if(this.isConnected && this.dataset.id === id) this.show(p);
    }
    show(p) {
        if(!p) { this.hidden = true; return; }
        this.hidden = false;
        this.innerHTML = `${p.track.length ? '<route-map class="rt-map"></route-map>' : ''}${p.plot ? plotSvg(p.plot) : ''}`;
        const map = /** @type {any} */ (this.querySelector('route-map'));
        map?.setTrack({points: p.track});
    }
}

customElements.define('ride-thumb', RideThumb);

export { RideThumb };
