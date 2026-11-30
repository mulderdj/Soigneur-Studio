//
// <training-page>: the Training page. Loads ride summaries and the plan,
// fills in old rides the first time the page is opened (backfill), and
// hands the data to the cards.
//

import { xf } from '../../functions.js';
import { history } from '../../training/history.js';
import { db } from '../../db.js';
import { today } from '../../training/dates.js';
import { countable } from '../../training/merge.js';
import { importFitFiles, importMessage } from '../../training/fit-import.js';
import { currentModel } from '../../training/rider-model.js';
import { coachView } from '../../coach/viewing.js';
import '../coach-bar.js';
import { api } from '../../account/api.js';
import { riders } from '../../riders.js';
import { createCommenter, unreadComments, markCommentsRead } from '../../coach/comments.js';
import { showToast } from '../toast.js';
import './calendar.js';
import './day-dialog.js';
import './form-card.js';
import './week-card.js';
import './health-card.js';
import './hr-thresholds.js';
import './progress-cards.js';
import { TrainingLayout } from './training-layout.js';
import './readiness-card.js';
import './model-cards.js';
import './insight-cards.js';

class TrainingPage extends HTMLElement {
    connectedCallback() {
        // the workout library as it is now: its change events may have fired before this page existed
        this.state = {ftp: 250, weight: 75, workouts: db.workouts ?? []};
        this.innerHTML = `
            <coach-bar></coach-bar>
            <div class="tp-tools">
                <button type="button" class="btn" data-import-fit>Import .fit files</button>
                <input type="file" class="tp-file" accept=".fit,application/vnd.ant.fit" multiple hidden>
            </div>
            <p class="tp-status card__note" hidden></p>
            <div class="tp-empty empty" hidden>
                <h2 class="empty__title">No rides yet</h2>
                <p>Ride with Soigneur and your rides, plan, form and progress show up here.
                   Signed in? Rides saved to your account appear too.</p>
            </div>
            <div class="tp-layout"></div>
            <div class="training">
                <readiness-card class="card tp-readiness"></readiness-card>
                <form-card class="card tp-form"></form-card>
                <week-card class="card tp-week"></week-card>
                <health-card class="card tp-health" hidden></health-card>
                <training-calendar class="card tp-calendar"></training-calendar>
                <volume-card class="card"></volume-card>
                <curve-card class="card"></curve-card>
                <model-card class="card"></model-card>
                <profile-card class="card"></profile-card>
                <zones-card class="card"></zones-card>
                <ftp-card class="card"></ftp-card>
                <efficiency-card class="card"></efficiency-card>
                <readiness-perf-card class="card"></readiness-perf-card>
                <decoupling-card class="card"></decoupling-card>
                <compliance-card class="card"></compliance-card>
                <durability-card class="card"></durability-card>
                <weight-card class="card"></weight-card>
            </div>
            <day-dialog></day-dialog>`;
        this.$status = this.querySelector('.tp-status');
        this.$empty = this.querySelector('.tp-empty');
        this.$dialog = this.querySelector('day-dialog');
        this.$file = this.querySelector('.tp-file');
        const card = sel => this.querySelector(`.training > ${sel}`);
        this.layout = new TrainingLayout({
            tools: this.querySelector('.tp-tools'), bar: this.querySelector('.tp-layout'), grid: this.querySelector('.training'),
            cards: {readiness: card('.tp-readiness'), form: card('.tp-form'), week: card('.tp-week'), health: card('.tp-health'), calendar: card('.tp-calendar'),
                    volume: card('volume-card'), curve: card('curve-card'), model: card('model-card'), profile: card('profile-card'), zones: card('zones-card'), ftp: card('ftp-card'),
                    efficiency: card('efficiency-card'), 'readiness-perf': card('readiness-perf-card'),
                    decoupling: card('decoupling-card'), compliance: card('compliance-card'), durability: card('durability-card'), weight: card('weight-card')},
        });
        this.querySelector('[data-import-fit]').addEventListener('click', () => this.$file.click());
        this.$file.addEventListener('change', () => this.importFiles());

        this.abort = new AbortController();
        const signal = {signal: this.abort.signal};
        xf.sub('db:ftp', x => { this.state.ftp = x; this.refresh(); }, signal);
        xf.sub('db:weight', x => { this.state.weight = x; }, signal);
        xf.sub('db:workouts', x => { this.state.workouts = x ?? []; }, signal);
        xf.sub('training:changed', () => this.refresh(), signal);
        xf.sub('db:page', page => { if(page === 'training') this.onShow(); }, signal);
        xf.sub('activity:restore', () => this.refresh(), signal);
        xf.sub('coach:viewing', async () => {
            this.querySelector('[data-import-fit]').hidden = !!coachView.viewing();
            this.$status.hidden = true;
            await this.refresh();
            this.noticeComments();
        }, signal);
        // a comment added or deleted in the day dialog: the calendar's counts follow
        this.addEventListener('comments-changed', e => {
            this.state.comments = e.detail.comments ?? [];
            const d = this.data();
            for(const el of this.querySelectorAll('.training > *')) el.data = d;
        }, signal);
        this.addEventListener('day-open', e => this.$dialog.open(e.detail.day, this.data(), {goal: !!e.detail.goal}), signal);
    }

    disconnectedCallback() {
        this.abort?.abort();
    }

    // the cards and the calendar count only rides that aren't hidden; the
    // day dialog lists every ride (allSummaries) so a hidden one can be shown
    // viewing a shared athlete: their numbers, read-only, with their model
    data() {
        const all = this.state.summaries ?? [];
        const base = {...this.state, comments: this.commenter ? (this.state.comments ?? []) : [], summaries: countable(all), allSummaries: all, today: today()};
        const v = this.athlete;
        if(!v) return base;
        return {...base, ftp: v.profile.ftp, weight: v.profile.weight, model: v.model, viewing: v.viewing, readOnly: !v.viewing?.plan};
    }

    async onShow() {
        await this.refresh();
        this.noticeComments();
        if(this.backfilled || this._backfilling || coachView.viewing()) return;
        this._backfilling = true;
        try {
            const result = await history.backfill({
                ftp: this.state.ftp, weight: this.state.weight,
                onProgress: ({done, total}) => {
                    if(total === 0) return;
                    this.$status.hidden = done >= total;
                    this.$status.textContent = `Reading ${done} of ${total} rides…`;
                },
            });
            this.backfilled = true;
            if(result.skipped.length) {
                this.$status.hidden = false;
                this.$status.textContent = `${result.skipped.length} ride${result.skipped.length === 1 ? '' : 's'} could not be read and ${result.skipped.length === 1 ? 'is' : 'are'} left out.`;
            }
        } catch(e) {
            console.warn(':training :backfill', e);
        } finally {
            this._backfilling = false;
        }
        this.refresh();
    }

    // rides from other devices or apps (e.g. a Garmin export), as .fit files
    async importFiles() {
        const files = [...(this.$file.files ?? [])];
        this.$file.value = '';
        if(files.length === 0) return;
        this.$status.hidden = false;
        this.$status.textContent = `Reading ${files.length} file${files.length === 1 ? '' : 's'}…`;
        try {
            const result = await importFitFiles(files, {ftp: this.state.ftp, weight: this.state.weight});
            this.$status.textContent = importMessage(result);
        } catch(e) {
            console.warn(':training :import', e);
            this.$status.textContent = 'The files could not be imported.';
        }
        this.refresh();
    }

    async refresh() {
        const source = coachView.source();
        // the day dialog writes to the athlete's plan when allowed, else to the rider's own
        this.$dialog.actions = coachView.actions() ?? history;
        // comments: on your own days when signed in, on an athlete's with the comment permission
        const v = coachView.viewing();
        const signedIn = !!riders.current()?.account?.token;
        this.commenter = !signedIn ? null : v ? (v.comment ? createCommenter({api, athleteId: v.athlete.id}) : null) : createCommenter({api});
        this.$dialog.commenter = this.commenter;
        this.state.comments = this.commenter ? await this.commenter.list().catch(() => this.state.comments ?? []) : [];
        if(source) return this.refreshAthlete(source);
        this.athlete = null;
        try {
            this.state.summaries = await history.summaries();
            this.state.plan = await history.planEntries();
            this.state.wellness = await history.wellnessDays();
        } catch(e) {
            return; // database not open yet
        }
        const d = this.data();
        const empty = d.allSummaries.length === 0 && d.plan.length === 0;
        this.$empty.hidden = !empty;
        for(const el of this.querySelectorAll('.training > *')) el.data = d;
    }

    // new comments by others on the days shown: a notice, then marked read
    async noticeComments() {
        if(!this.commenter || !riders.current()?.account?.token) return;
        const v = coachView.viewing();
        const me = riders.current()?.account?.accountId ?? null;
        const unread = await unreadComments(api);
        const row = unread.find(u => u.athleteId === (v ? v.athlete.id : me));
        if(!row) return;
        showToast({text: `${row.count} new comment${row.count === 1 ? '' : 's'} from ${row.authors.join(', ')}: see the 💬 days on the calendar.`, tone: 'info', duration: 8000});
        await markCommentsRead(api, row.athleteId);
        xf.dispatch('shares:changed', Date.now());
    }

    async refreshAthlete(source) {
        const viewing = coachView.viewing();
        try {
            const [profile, summaries, plan, wellness] = await Promise.all([
                source.profile(), source.summaries(), source.planEntries(), source.wellnessDays()]);
            if(coachView.source() !== source) return; // switched meanwhile
            this.state.summaries = summaries;
            this.state.plan = plan;
            this.state.wellness = wellness;
            const t = today();
            const model = currentModel({summaries: countable(summaries), today: t, ftp: profile.ftp, typedWprime: profile.wprime,
                                        settings: {mode: 'ask', use: null, table: 'men'}});
            this.athlete = {profile, model, viewing};
        } catch(e) {
            this.$status.hidden = false;
            this.$status.textContent = `${viewing?.athlete?.displayName ?? 'This athlete'}'s training could not be loaded: ${e.message}`;
            return;
        }
        this.$status.hidden = true;
        this.$empty.hidden = true;
        const d = this.data();
        for(const el of this.querySelectorAll('.training > *')) el.data = d;
    }
}

customElements.define('training-page', TrainingPage);

export { TrainingPage };
