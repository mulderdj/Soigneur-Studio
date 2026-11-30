// @ts-check
//
// <coach-bar>: on the Training page, whose training it shows when athletes
// share theirs with this account (sharing): "Me" and one chip per athlete,
// and while viewing an athlete, a banner saying whose data it is and what
// the share allows. Hidden for riders nobody shares with.
//

import { xf } from '../functions.js';
import { riders } from '../riders.js';
import { api } from '../account/api.js';
import { coachView } from '../coach/viewing.js';
import { unreadComments } from '../coach/comments.js';
import { esc } from './training/format.js';

class CoachBar extends HTMLElement {
    connectedCallback() {
        this.hidden = true;
        this.shares = [];
        this.pending = 0;
        this.abortController = new AbortController();
        const signal = {signal: this.abortController.signal};
        xf.sub('db:page', page => { if(page === 'training' || page === 'plan' || page === 'progress') this.load(); }, signal);
        xf.sub('coach:viewing', () => this.render(), signal);
        xf.sub('shares:changed', () => this.load(), signal);
        this.addEventListener('click', e => {
            const b = /** @type {HTMLElement} */ (e.target)?.closest?.('[data-athlete]');
            if(!b) return;
            const id = b.getAttribute('data-athlete');
            if(!id) coachView.close();
            else coachView.open(this.shares.find(s => s.athlete.id === id));
        }, signal);
        this.load();
    }

    disconnectedCallback() {
        this.abortController?.abort();
    }

    async load() {
        if(!riders.current()?.account?.token) {
            this.shares = [];
            this.pending = 0;
            coachView.close();
            return this.render();
        }
        try {
            const [{received = []}, unread] = await Promise.all([api.get('/me/shares'), unreadComments(api)]);
            this.unread = new Map(unread.map(u => [u.athleteId, u.count]));
            this.shares = received.filter(s => s.status === 'active');
            this.pending = received.filter(s => s.status === 'pending').length;
        } catch(e) {
            return; // offline: keep what's shown
        }
        // a share that ended while viewing it
        const v = coachView.viewing();
        const now = v ? this.shares.find(s => s.athlete.id === v.athlete.id) : null;
        if(v && !now) coachView.close();
        else if(v && now && (now.health !== v.health || now.plan !== v.plan || now.comment !== v.comment)) coachView.open(now);
        this.render();
    }

    render() {
        const v = coachView.viewing();
        this.hidden = this.shares.length === 0 && this.pending === 0 && !v;
        if(this.hidden) { this.innerHTML = ''; return; }
        const chip = (id, label, on) => {
            const n = id ? (this.unread?.get(id) ?? 0) : 0;
            return `<button type="button" class="segmented__opt" data-athlete="${esc(id)}" aria-pressed="${on}">${esc(label)}${
                n ? ` <span class="coach-bar__new" aria-label="${n} new comment${n === 1 ? '' : 's'}">💬 ${n}</span>` : ''}</button>`;
        };
        const allows = v ? ['training', v.health ? 'health' : '', v.plan ? 'plan' : '', v.comment ? 'comments' : ''].filter(Boolean).join(', ') : '';
        this.innerHTML = `
            <div class="coach-bar">
                ${this.shares.length ? `<div class="segmented coach-bar__who" role="group" aria-label="Whose training">
                    ${chip('', 'Me', !v)}
                    ${this.shares.map(s => chip(s.athlete.id, s.athlete.displayName, v?.athlete.id === s.athlete.id)).join('')}
                </div>` : ''}
                ${this.pending ? `<p class="card__note coach-bar__note">${this.pending} invite${this.pending === 1 ? '' : 's'} to see someone's training: accept in the rider menu, under Sharing.</p>` : ''}
            </div>
            ${v ? `<p class="coach-bar__banner" role="status">Viewing <b>${esc(v.athlete.displayName)}</b>'s training (shared: ${esc(allows)}). ${
                v.plan ? 'Workouts you plan show your name.' : 'Read-only.'}</p>` : ''}`;
    }
}

customElements.define('coach-bar', CoachBar);
