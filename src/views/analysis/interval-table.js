//
// <interval-table>: a ride's intervals — from the workout's steps, the
// file's laps, or found from power — one compact line each (time, average
// against target, status); a tap opens its details below it and zooms the
// chart to it ('interval-zoom' {start, end}, bubbles). Recoveries stay
// folded away behind a toggle.
//
//   el.data = {analysis, ftp}
//   el.openAt(index)   open the interval holding that sample (a click on the chart)
//

import { esc } from '../training/format.js';

const SOURCE = {
    workout: 'From the workout\'s steps.',
    laps: 'From the laps in the ride\'s file.',
    detected: 'Found from your power: 30 s or more at 88 % of FTP or above.',
};
const STATUS = {'done': 'Done', 'cut-short': 'Cut short', 'skipped': 'Skipped'};
const num = x => Number.isFinite(x);
const w = x => (num(x) ? `${Math.round(x)}` : '–');
const pct = x => (num(x) ? `${Math.round(x * 100)} %` : '–');
const signed = (x, unit = '') => {
    if(!num(x)) return '–';
    const r = Math.round(x);
    return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r)}${unit}`;
};
// 4:00, 1:02:30
const clock = s => {
    if(!num(s)) return '–';
    const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

// how close a rep came to its target: within 5 % good, 10 % fair
const closeness = pctDiff => (!num(pctDiff) ? null : Math.abs(pctDiff) <= 5 ? 'good' : Math.abs(pctDiff) <= 10 ? 'fair' : 'off');

class IntervalTable extends HTMLElement {
    connectedCallback() {
        if(this.listening) return;
        this.listening = true;
        this.open = null;           // the interval whose details show
        this.showRests = false;
        this.addEventListener('click', e => {
            const t = /** @type {HTMLElement} */ (e.target);
            if(t.closest('[data-rests]')) { this.showRests = !this.showRests; this.render(); return; }
            const b = t.closest('[data-toggle]');
            if(!b) return;
            const i = Number(b.getAttribute('data-toggle'));
            this.open = this.open === i ? null : i;
            this.render();
            const zoom = b.getAttribute('data-zoom');
            if(this.open === i && zoom) {
                const [start, end] = zoom.split(',').map(Number);
                this.dispatchEvent(new CustomEvent('interval-zoom', {bubbles: true, detail: {start, end}}));
            }
        });
        this.render();
    }

    set data(d) { this._data = d; this.open = null; this.render(); }

    // a click on the chart: open the interval holding that sample (showing
    // the recoveries if it is one) and bring it into view
    openAt(index) {
        const list = this._data?.analysis?.intervals ?? [];
        const i = list.findIndex(iv => iv.start !== null && index >= iv.start && index < iv.end);
        if(i < 0) return false;
        if(list[i].kind === 'rest') this.showRests = true;
        this.open = i;
        this.render();
        this.querySelector(`[data-iv="${i}"]`)?.scrollIntoView?.({block: 'nearest', behavior: 'smooth'});
        return true;
    }

    label(iv) {
        if(iv.kind === 'work') return `Rep ${iv.rep}`;
        if(iv.kind === 'lap') return `Lap ${iv.lap}`;
        return 'Recovery';
    }

    details(iv, rep, {power, planned}) {
        const s = iv.stats;
        const items = [
            ...(power ? [['NP', `${w(s?.np)} W`], ['% FTP', num(s?.pctFtp) ? `${Math.round(s.pctFtp)} %` : '–']] : []),
            ...(planned && power && iv.kind === 'work' ? [['± target', rep ? signed(rep.diffW, ' W') : '–'], ['On target', pct(s?.onTarget)]] : []),
            ...(power ? [['Fade', num(s?.fade) ? signed(s.fade * 100, ' %') : '–']] : []),
            ['HR', num(s?.avgHr) ? `${s.avgHr}${num(s.maxHr) ? ` / ${s.maxHr}` : ''} bpm` : '–'],
            ['HR drift', num(s?.hrDrift) ? `${signed(s.hrDrift)} bpm` : '–'],
            ['Cadence', num(s?.avgCadence) ? `${w(s.avgCadence)} rpm` : '–'],
        ];
        return `<dl class="it-detail">${items.map(([k, v]) => `<div><dt>${k}</dt><dd data-l="${k}">${v}</dd></div>`).join('')}</dl>`;
    }

    render() {
        if(!this._data || !this.isConnected) return;
        const {analysis} = this._data;
        const list = analysis.intervals ?? [];
        if(!list.length) {
            this.innerHTML = `<div class="card it"><h2 class="card__title">Intervals</h2>
                <p class="card__note">${analysis.hasPower ?
                    'No intervals in this ride: no workout, no laps, and no efforts of 30 s or more at 88 % of FTP.' :
                    'No intervals in this ride: no workout or laps, and no power to find efforts from.'}</p></div>`;
            return;
        }
        const planned = analysis.intervalSource === 'workout';
        const reps = new Map((analysis.reps ?? []).map(r => [r.rep, r]));
        const power = analysis.hasPower;
        const rests = list.filter(iv => iv.kind === 'rest').length;
        const rows = list.map((iv, i) => {
            if(iv.kind === 'rest' && !this.showRests) return '';
            const s = iv.stats;
            const rep = iv.kind === 'work' ? reps.get(iv.rep) : null;
            const status = rep ? rep.status : null;
            const open = this.open === i;
            const target = planned && num(iv.target) && iv.target > 0 ? iv.target : null;
            // the headline number: watts (against the target), else heart rate
            const main = power
                ? `<span class="it-avg"${rep ? ` data-close="${closeness(rep.diffPct) ?? ''}"` : ''}><b>${w(s?.avgPower)}</b>${target ? ` / ${w(target)}` : ''} W</span>`
                : `<span class="it-avg"><b>${num(s?.avgHr) ? s.avgHr : '–'}</b> bpm</span>`;
            const name = esc(this.label(iv));
            return `<li class="it-row${iv.kind === 'work' ? ' is-work' : ''}${iv.kind === 'rest' ? ' is-rest' : ''}${open ? ' is-open' : ''}" data-iv="${i}">
                <button type="button" class="it-sum" data-toggle="${i}"${iv.start !== null ? ` data-zoom="${iv.start},${iv.end}"` : ''}
                    aria-expanded="${open}" aria-label="${name}: ${open ? 'hide' : 'show'} details${iv.start !== null ? ' and zoom the chart to it' : ''}">
                    <span class="it-name">${name}</span>
                    <span class="it-time" data-l="Time">${clock(s ? s.duration : iv.planned)}</span>
                    ${main}
                    <span class="it-state">${status && status !== 'done' ? `<span class="badge it-status" data-status="${status}">${STATUS[status]}</span>` : ''}</span>
                    <span class="it-chev" aria-hidden="true"></span>
                </button>
                ${open ? this.details(iv, rep, {power, planned}) : ''}
            </li>`;
        }).join('');
        this.innerHTML = `<div class="card it">
            <div class="it-head">
                <h2 class="card__title">Intervals</h2>
                ${rests ? `<button type="button" class="btn btn--quiet it-rests" data-rests aria-pressed="${this.showRests}">${this.showRests ? 'Hide' : 'Show'} recoveries (${rests})</button>` : ''}
            </div>
            <p class="card__note it-source">${esc(SOURCE[analysis.intervalSource] ?? '')} Tap an interval, here or on the chart, for its details.</p>
            <ul class="it-list">${rows}</ul>
        </div>`;
    }
}

customElements.define('interval-table', IntervalTable);

export { IntervalTable };
