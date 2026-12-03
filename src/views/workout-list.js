// @ts-check
import { xf, exists, empty, equals, escapeHtml } from '../functions.js';
import { models } from '../models/models.js';
import { intervalsToGraph, courseToGraph, renderInfo } from './workout-graph.js';
import { bindActivate } from './data-views.js';

/** @type {Map<string, {workout: any, ftp: number}>} */
const workoutStore = new Map();

/** @type {WeakMap<Element, any>} */
const observedGraphs = new WeakMap();
const sharedResizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(entries => {
        for(const entry of entries) {
            const item = observedGraphs.get(entry.target);
            if(item) item.onWindowResize();
        }
    })
    : null;

const radioOff = `
        <svg class="radio radio-off">
            <use href="#icon--radio-off">
        </svg>`;

const radioOn = `
        <svg class="radio radio-on">
            <use href="#icon--radio-on">
        </svg>`;

const options = `
        <svg class="workout--options-btn control--btn--icon">
            <use href="#icon--options">
        </svg>`;

function workoutTemplate(workout) {
    let duration = '';
    if(workout.meta.duration) {
        duration = `${Math.round(workout.meta.duration / 60)} min`;
    }
    if(workout.meta.distance) {
        duration = `${(workout.meta.distance / 1000).toFixed(2)} km`;
    }
    const id = escapeHtml(workout.id);
    const name = escapeHtml(workout.meta.name);
    const category = escapeHtml(workout.meta.category);
    const description = escapeHtml(workout.meta.description);
    const selected = Boolean(workout.selected);
    return `<workout-item class='workout cf' id="${id}" metric="ftp">
                <div class="workout--info">
                    <div class="workout--short-info">
                        <div class="workout--summary" role="button" tabindex="0" aria-expanded="false">
                            <div class="workout--name">${name}</div>
                            <div class="workout--type">${category}</div>
                            <div class="workout--duration">${duration}</div>
                            <button type="button" class="workout--select" id="btn${id}" aria-label="Select ${name}" aria-pressed="${selected}">${selected ? radioOn : radioOff}
                            </button>
                            <button type="button" class="workout--options" aria-label="Options for ${name}" aria-expanded="false">${options}</button>
                        </div>
                    </div>
                    <div class="workout--full-info">
                        <div class="workout-list--graph-cont">${workout.graph ?? ''}</div>
                        <div class="workout--description">${description}</div>
                    </div>
                </div>
                <div class="workout--actions">
                    <button type="button" class="workout--remove" aria-label="Delete ${name}">Delete</button>
                </div>
            </workout-item>`;
}

class WorkoutList extends HTMLElement {
    constructor() {
        super();
        this.state = [];
        this.ftp = 0;
        this.items = [];
        this.postInit();
        this.workout = {};
    }
    postInit() { return; }
    connectedCallback() {
        const self = this;
        this.abortController = new AbortController();
        this.signal = { signal: self.abortController.signal };

        xf.sub(`db:workouts`, this.onWorkouts.bind(this), this.signal);
        xf.sub('db:workout',  this.onWorkout.bind(this), this.signal); // ?
        xf.sub(`db:ftp`,      this.onFTP.bind(this), this.signal);
    }
    disconnectedCallback() {
        this.abortController.abort();
    }
    getWidth() {
        return window.innerWidth;
    }
    onWorkout(value) {
        this.workout = value;
    }
    onFTP(value) {
        if(!equals(value, this.ftp)) {
            this.ftp = value;
            if(!empty(this.state)) {
                this.render();
            }
        }
    }
    onWorkouts(value) {
        this.state = value;
        this.render();
    }
    getViewPort() {
        const self = this;

        const $el = document.querySelector('#workouts-page');
        const fontSize = parseInt(window.getComputedStyle($el).getPropertyValue('font-size'));
        const em = 8;

        const width = self.getWidth();
        const height = fontSize * em;
        const aspectRatio = width / height;


        return {
            height,
            width,
            aspectRatio,
        };
    }
    stateToHtml(state, ftp, selectedWorkout) {
        const viewPort = this.getViewPort();

        return state.reduce((acc, workout) => {
            const selected = equals(workout.id, selectedWorkout?.id);
            workoutStore.set(workout.id, {workout, ftp});
            let graph = '';
            if(selected) {
                graph = exists(workout.intervals)
                    ? intervalsToGraph(workout, ftp, viewPort)
                    : courseToGraph(workout, viewPort);
            }
            workout = Object.assign(workout, {graph, selected});
            return acc + workoutTemplate(workout);
        }, '');
    }
    render() {
        this.innerHTML = this.stateToHtml(this.state, this.ftp, this.workout);
    }
}



class WorkoutListItem extends HTMLElement {
    constructor() {
        super();
        this.state = '';
        this.isExpanded = false;
        this.isSelected = false;
        this.optionsActive = false;
    }
    connectedCallback() {
        const self = this;
        this.infoCont = this.querySelector('.workout--info');
        this.summary = this.querySelector('.workout--summary');
        /** @type {HTMLElement} */
        this.description = this.querySelector('.workout--full-info');
        this.selectBtn = this.querySelector('.workout--select');
        this.optionsBtn = this.querySelector('.workout--options');
        this.removeBtn = this.querySelector('.workout--remove');
        this.indicator = this.selectBtn;
        this.id = this.getAttribute('id');

        this.abortController = new AbortController();
        this.signal = { signal: self.abortController.signal };

        this.dom = {};
        this.dom.cont = this.querySelector('.workout-list--graph-cont');
        this.dom.info = this.querySelector('.graph--info--cont');
        this._graphRendered = Boolean(this.dom.cont && this.dom.cont.innerHTML.trim());
        this.viewPort = this.getViewPort();

        xf.sub('db:workout', this.onWorkout.bind(this), this.signal);
        bindActivate(this.summary, this.toggleExpand.bind(this), this.signal);
        bindActivate(this.optionsBtn, this.toggleOptions.bind(this), this.signal);
        bindActivate(this.selectBtn, this.onRadio.bind(this), this.signal);

        bindActivate(this.removeBtn, this.onRemove.bind(this), this.signal);

        this.addEventListener('mouseover', this.onHover.bind(this), this.signal);
        this.addEventListener('mouseout', this.onMouseOut.bind(this), this.signal);
        this.dom.cont?.addEventListener('click', this.onTap.bind(this), this.signal);
        document.addEventListener('pointerdown', (e) => {
            if(this.dom?.info && e.target instanceof Node && !this.contains(e.target)) {
                this.dom.info.style.display = 'none';
                this._tappedBar = null;
            }
        }, this.signal);
    }
    disconnectedCallback() {
        if(sharedResizeObserver && this.dom?.cont) {
            sharedResizeObserver.unobserve(this.dom.cont);
        }
        this.abortController.abort();
    }
    ensureGraph() {
        if(this._graphRendered || !this.dom?.cont) return;
        const entry = workoutStore.get(this.id);
        if(!entry) return;
        const {workout, ftp} = entry;
        const rect = this.dom.cont.getBoundingClientRect();
        const width = rect.width || window.innerWidth || 320;
        const height = rect.height || 128;
        const viewPort = {width, height, aspectRatio: width / height};
        this.dom.cont.innerHTML = exists(workout.intervals)
            ? intervalsToGraph(workout, ftp, viewPort)
            : courseToGraph(workout, viewPort);
        this.dom.info = this.querySelector('.graph--info--cont');
        this._graphRendered = true;
    }
    toggleExpand(e) {
        if(e?.target instanceof Element && e.target.closest('.workout--options, .workout--select')) {
            return;
        }
        if(this.isExpanded) {
            this.collapse();
        } else {
            this.expand();
        }
    }
    expand() {
        this.description.style.display = 'block';
        this.isExpanded = true;
        this.summary?.setAttribute('aria-expanded', 'true');
        this.ensureGraph();
        if(sharedResizeObserver && this.dom?.cont) {
            observedGraphs.set(this.dom.cont, this);
            sharedResizeObserver.observe(this.dom.cont);
        }
    }
    collapse() {
        this.description.style.display = 'none';
        this.isExpanded = false;
        this.summary?.setAttribute('aria-expanded', 'false');
        if(sharedResizeObserver && this.dom?.cont) {
            sharedResizeObserver.unobserve(this.dom.cont);
        }
    }
    toggleSelect(id) {
        if(equals(this.id, id)) {
            if(!this.isSelected) {
                this.select();
                this.expand();
            }
        } else {
            this.diselect();
        }
    }
    select() {
        this.indicator.innerHTML = radioOn;
        this.indicator.setAttribute('aria-pressed', 'true');
        this.isSelected = true;
    }
    diselect() {
        this.indicator.innerHTML = radioOff;
        this.indicator.setAttribute('aria-pressed', 'false');
        this.isSelected = false;
    }
    toggleOptions(e) {
        e?.stopPropagation?.();
        if(this.optionsActive) {
            this.hideOptions();
        } else {
            this.showOptions();
        }
    }
    showOptions() {
        this.infoCont.classList.remove('options-hide');
        this.infoCont.classList.add('options-show');
        this.optionsActive = true;
        this.optionsBtn?.setAttribute('aria-expanded', 'true');
    }
    hideOptions() {
        this.infoCont.classList.remove('options-show');
        this.infoCont.classList.add('options-hide');
        this.optionsActive = false;
        this.optionsBtn?.setAttribute('aria-expanded', 'false');
    }
    onWorkout(workout) {
        this.workout = workout;
        this.toggleSelect(workout.id);
    }
    onRadio(e) {
        e.stopPropagation();
        xf.dispatch('ui:workout:select', this.id);
    }
    onRemove(e) {
        console.log(`:ui :workout :remove :id '${this.id}'`);
        xf.dispatch('ui:workout:remove', this.id);
    }
    onUpdate(value) {
        if(!equals(value, this.state)) {
            this.state = value;
            this.render();
        }
    }
    showBarInfo(target) {
        if(!exists(target) || !this.dom?.info) return;
        const power        = target.getAttribute('power');
        const cadence      = target.getAttribute('cadence');
        const slope        = target.getAttribute('slope');
        const duration     = target.getAttribute('duration');
        const distance     = target.getAttribute('distance');
        const intervalRect = target.getBoundingClientRect();
        this.viewPort      = this.getViewPort();

        this.renderInfo({
            power,
            cadence,
            slope,
            duration,
            distance,
            intervalRect,
            contRect: this.viewPort,
            dom: this.dom,
        });
    }
    onHover(e) {
        const target = this.querySelector('.graph--bar:hover');
        if(exists(target)) this.showBarInfo(target);
    }
    onTap(e) {
        if(!(e.target instanceof Element)) return;
        const target = e.target.closest('.graph--bar');
        if(!target) {
            if(this.dom?.info) this.dom.info.style.display = 'none';
            this._tappedBar = null;
            return;
        }
        if(this._tappedBar === target && this.dom?.info?.style.display === 'block') {
            this.dom.info.style.display = 'none';
            this._tappedBar = null;
            return;
        }
        this._tappedBar = target;
        this.showBarInfo(target);
    }
    onMouseOut(e) {
        if(this._tappedBar) return;
        if(this.dom?.info) this.dom.info.style.display = 'none';
    }
    getViewPort() {
        const rect = this.dom.cont.getBoundingClientRect();
        return {
            width: rect.width,
            height: rect.height,
            left: rect.left,
            aspectRatio: rect.width / rect.height,
        };
    }
    onWindowResize(e) {
        this.viewPort = this.getViewPort();
    }
    render() {}
    renderInfo(args = {}) {
        renderInfo(args);
    }
}

customElements.define('workout-list', WorkoutList);
customElements.define('workout-item', WorkoutListItem);

export {
    radioOff,
    radioOn,
    options,
    workoutTemplate,
};

