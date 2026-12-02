// @ts-check
//
// Edit layout: move, size and remove the tiles of one list (a Ride screen,
// the Training cards). The page renders the list as [data-tile] children of
// a container; the editor adds a bar to each (handle, size, remove), and
// reports every change as a new list through onChange — the page saves it
// and renders again, then calls refresh().
//
//   const editor = new LayoutEditor(container, {
//       list: () => [{id, size}], sizesOf: id => [...], nameOf: id => 'Power',
//       onChange: list => …, announce: text => …,           // announce optional
//       onDragEdge: (side, id) => …,                          // optional (Ride screens)
//   });
//   editor.start(); … editor.stop();
//
// Moving: drag the handle (a mouse at once; a finger after holding it
// 300 ms, so a quick swipe still scrolls), or focus the handle and use the
// arrow keys. Enter cycles the size, Delete removes.
//
// Sizing (grid lists): drag a tile's right edge (width, in twelfths), its
// bottom edge (height, in rows) or its corner (both); the − / + steppers and
// the [ ] - + keys do the same.
//

import { esc } from './training/format.js';

const HOLD_MS = 300;
const SLOP = 8;          // px a finger may wander before the hold counts as a scroll
const EDGE = 24;         // px from the container's side that counts as its edge

const SIZE_LABEL = {small: 'Small', wide: 'Wide', large: 'Large', narrow: 'Narrow', full: 'Full'};

function editList(list, op, sizesOf, grid = null) {
    const out = list.map(t => ({...t}));
    if(op.move) {
        const [from, to] = op.move;
        if(from < 0 || from >= out.length) return out;
        const [item] = out.splice(from, 1);
        out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
    } else if(op.size != null) {
        const t = out[op.size];
        const sizes = t ? sizesOf(t.id) ?? [] : [];
        if(sizes.length) t.size = sizes[(sizes.indexOf(t.size) + 1) % sizes.length];
    } else if(op.w) {
        const [i, delta] = op.w;
        const t = out[i];
        if(t) {
            const maxW = grid?.maxW ?? 12;
            const curW = grid?.widthOf ? grid.widthOf(t) : (t.w ?? maxW);
            const curH = grid?.heightOf ? grid.heightOf(t) : (t.h ?? 1);
            t.w = Math.max(1, Math.min(maxW, curW + delta));
            if(t.h == null) t.h = curH;
            if(grid?.sizeForWidth) t.size = grid.sizeForWidth(t.w);
        }
    } else if(op.h) {
        const [i, delta] = op.h;
        const t = out[i];
        if(t) {
            const maxH = grid?.maxH ?? 6;
            const curW = grid?.widthOf ? grid.widthOf(t) : (t.w ?? (grid?.maxW ?? 12));
            const curH = grid?.heightOf ? grid.heightOf(t) : (t.h ?? 1);
            t.h = Math.max(1, Math.min(maxH, curH + delta));
            if(t.w == null) t.w = curW;
        }
    } else if(op.hide != null) {
        out.splice(op.hide, 1);
    } else if(op.add) {
        if(!out.some(t => t.id === op.add.id)) out.push({...op.add});
    }
    return out;
}

function editLocked(state = {}) {
    return state.watchStatus === 'started' || state.watchStatus === 'paused' || state.workoutStatus === 'started';
}

class LayoutEditor {
    constructor(container, opts) {
        this.container = container;
        this.opts = opts;
        this.active = false;
        this.onClickCapture = e => {
            // taps on a tile's content don't reach it (no tile switching while editing)
            if(!e.target.closest('.le-bar') && e.target.closest('[data-tile]')) { e.stopPropagation(); e.preventDefault(); }
        };
        this.onClick = e => this.click(e);
        this.onKey = e => this.key(e);
        this.onDown = e => this.down(e);
    }

    start() {
        if(this.active) return;
        this.active = true;
        this.container.classList.add('is-editing');
        this.container.addEventListener('click', this.onClickCapture, true);
        this.container.addEventListener('click', this.onClick);
        this.container.addEventListener('keydown', this.onKey);
        this.container.addEventListener('pointerdown', this.onDown);
        this.refresh();
    }

    stop() {
        if(!this.active) return;
        this.active = false;
        this.cancelDrag();
        this.resizeEnd(false);
        this.container.classList.remove('is-editing');
        this.container.removeEventListener('click', this.onClickCapture, true);
        this.container.removeEventListener('click', this.onClick);
        this.container.removeEventListener('keydown', this.onKey);
        this.container.removeEventListener('pointerdown', this.onDown);
        this.container.querySelectorAll('.le-bar').forEach(b => b.remove());
    }

    name(id) { return this.opts.nameOf?.(id) ?? id; }

    // (re)adds the bar to every tile; call after the page renders again
    refresh() {
        if(!this.active) return;
        const list = this.opts.list();
        const grid = this.opts.grid;
        for(const el of this.tiles()) {
            el.querySelector(':scope > .le-bar')?.remove();
            const id = el.dataset.tile, size = el.dataset.size, name = esc(this.name(id));
            const item = list.find(t => t.id === id);
            let controls = '';
            if(grid && item) {
                const maxW = grid.maxW ?? 12;
                const maxH = grid.maxH ?? 6;
                const w = grid.widthOf ? grid.widthOf(item) : (item.w ?? maxW);
                const h = grid.heightOf ? grid.heightOf(item) : (item.h ?? 1);
                controls = `
                    <div class="le-dims">
                        <span class="le-step" title="Width (twelfths)">
                            <button type="button" class="le-step__btn" data-le-w="-1" ${w <= 1 ? 'disabled' : ''} aria-label="Narrower ${name}">−</button>
                            <span class="le-step__val" data-le-w-val>${w}/${maxW}</span>
                            <button type="button" class="le-step__btn" data-le-w="1" ${w >= maxW ? 'disabled' : ''} aria-label="Wider ${name}">+</button>
                        </span>
                        <span class="le-step" title="Height (rows)">
                            <button type="button" class="le-step__btn" data-le-h="-1" ${h <= 1 ? 'disabled' : ''} aria-label="Shorter ${name}">−</button>
                            <span class="le-step__val" data-le-h-val>${h}×</span>
                            <button type="button" class="le-step__btn" data-le-h="1" ${h >= maxH ? 'disabled' : ''} aria-label="Taller ${name}">+</button>
                        </span>
                    </div>`;
            } else {
                const sizes = this.opts.sizesOf?.(id) ?? [];
                if(sizes.length > 1) {
                    controls = `<button type="button" class="le-btn le-size" data-le-size aria-label="Size of ${name}: ${esc(size)}">${esc(SIZE_LABEL[size] ?? size)}</button>`;
                }
            }
            el.insertAdjacentHTML('beforeend', `
                <div class="le-bar">
                    <button type="button" class="le-btn le-handle" data-le-handle aria-label="Move ${name}" title="Drag, or use the arrow keys">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h2v2H9zm4 0h2v2h-2zM9 11h2v2H9zm4 0h2v2h-2zm-4 6h2v2H9zm4 0h2v2h-2z"/></svg>
                    </button>
                    <span class="le-name">${name}</span>
                    <button type="button" class="le-btn le-hide" data-le-hide aria-label="Remove ${name}">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"/></svg>
                    </button>
                    ${controls}
                    ${grid && item ? `
                    <span class="le-edge le-edge--e" data-le-edge="e" aria-hidden="true"></span>
                    <span class="le-edge le-edge--s" data-le-edge="s" aria-hidden="true"></span>
                    <span class="le-edge le-edge--se" data-le-edge="se" aria-hidden="true"></span>` : ''}
                </div>`);
        }
        if(this.focusId) {
            this.tiles().find(el => el.dataset.tile === this.focusId)?.querySelector('[data-le-handle]')?.focus();
            this.focusId = null;
        }
    }

    tiles() { return [...this.container.querySelectorAll(':scope > [data-tile]')]; }

    indexOf(el) {
        const id = el?.closest('[data-tile]')?.dataset.tile;
        return this.opts.list().findIndex(t => t.id === id);
    }

    apply(op, said) {
        const next = editList(this.opts.list(), op, this.opts.sizesOf, this.opts.grid);
        this.opts.onChange(next);
        if(said) this.opts.announce?.(said(next));
    }

    click(e) {
        const i = this.indexOf(e.target);
        if(i < 0) return;
        const id = this.opts.list()[i].id;
        const wBtn = e.target.closest('[data-le-w]');
        const hBtn = e.target.closest('[data-le-h]');
        if(wBtn) {
            this.focusId = null;
            const delta = Number(wBtn.dataset.leW);
            this.apply({w: [i, delta]}, next => `${this.name(id)}: width ${next[i].w}/${this.opts.grid?.maxW ?? 12}`);
        } else if(hBtn) {
            this.focusId = null;
            const delta = Number(hBtn.dataset.leH);
            this.apply({h: [i, delta]}, next => `${this.name(id)}: height ${next[i].h} rows`);
        } else if(e.target.closest('[data-le-size]')) {
            this.focusId = null;
            this.apply({size: i}, next => `${this.name(id)}: ${SIZE_LABEL[next[i].size] ?? next[i].size}`);
        } else if(e.target.closest('[data-le-hide]')) {
            this.apply({hide: i}, () => `${this.name(id)} removed`);
        }
    }

    key(e) {
        if(!e.target.closest('[data-le-handle]')) return;
        const i = this.indexOf(e.target);
        if(i < 0) return;
        const id = this.opts.list()[i].id;
        const len = this.opts.list().length;
        let op = null, said = null;
        if(e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            if(i > 0) op = {move: [i, i - 1]}, said = () => `${this.name(id)} moved to place ${i}`;
        } else if(e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            if(i < len - 1) op = {move: [i, i + 1]}, said = () => `${this.name(id)} moved to place ${i + 2}`;
        } else if(this.opts.grid && (e.key === '[' || e.key === ']')) {
            op = {w: [i, e.key === ']' ? 1 : -1]};
            said = next => `${this.name(id)}: width ${next[i].w}/${this.opts.grid?.maxW ?? 12}`;
        } else if(this.opts.grid && (e.key === '-' || e.key === '+' || e.key === '=')) {
            op = {h: [i, e.key === '-' ? -1 : 1]};
            said = next => `${this.name(id)}: height ${next[i].h} rows`;
        } else if(!this.opts.grid && (e.key === 'Enter' || e.key === ' ')) {
            op = {size: i}; said = next => `${this.name(id)}: ${SIZE_LABEL[next[i].size] ?? next[i].size}`;
        } else if(e.key === 'Delete' || e.key === 'Backspace') {
            op = {hide: i}; said = () => `${this.name(id)} removed`;
        } else return;
        e.preventDefault();
        if(!op) return;
        if(!op.hide) this.focusId = id;
        this.apply(op, said);
    }

    // --- dragging ---

    down(e) {
        const edgeEl = e.target.closest?.('[data-le-edge]');
        if(edgeEl && this.opts.grid && (e.button ?? 0) === 0) { this.startResize(e, edgeEl); return; }
        const handle = e.target.closest('[data-le-handle]');
        if(!handle || (e.button ?? 0) !== 0) return;
        const from = this.indexOf(handle);
        if(from < 0) return;
        const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
        this.drag = {id: this.opts.list()[from].id, from, to: from, x0: e.clientX, y0: e.clientY, live: !touch, moved: false};
        if(touch) this.drag.timer = setTimeout(() => { if(this.drag) this.drag.live = true; this.mark(); }, HOLD_MS);
        else e.preventDefault();
        this.onMove = ev => this.move(ev);
        this.onUp = ev => this.up(ev);
        this.onCancel = () => this.cancelDrag();
        document.addEventListener('pointermove', this.onMove);
        document.addEventListener('pointerup', this.onUp);
        document.addEventListener('pointercancel', this.onCancel);
        handle.setPointerCapture?.(e.pointerId);
    }

    move(e) {
        const d = this.drag;
        if(!d) return;
        const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
        if(!d.live) {
            if(dist > SLOP) this.cancelDrag();       // a swipe, not a hold: let the page scroll
            return;
        }
        if(dist > 4) d.moved = true;
        e.preventDefault?.();
        d.to = this.slotAt(e.clientX, e.clientY);
        d.edge = this.edgeAt(e.clientX);
        this.mark();
    }

    up(e) {
        const d = this.drag;
        if(!d) return;
        const {id, from, live, moved, edge} = d;
        const to = live && moved ? this.slotAt(e.clientX, e.clientY) : from;
        this.cancelDrag();
        if(!live || !moved) return;
        if(edge && this.opts.onDragEdge) { this.opts.onDragEdge(edge, id); return; }
        if(to === from) return;
        this.apply({move: [from, to]}, () => `${this.name(id)} moved to place ${to + 1}`);
    }

    // --- sizing by dragging an edge ---
    startResize(e, edgeEl) {
        const i = this.indexOf(edgeEl);
        const el = edgeEl.closest('[data-tile]');
        const gridEl = el?.parentElement;
        if(i < 0 || !el || !gridEl) return;
        e.preventDefault();
        e.stopPropagation();
        const grid = this.opts.grid;
        const item = this.opts.list()[i];
        const cs = getComputedStyle(gridEl);
        const px = v => parseFloat(v) || 0;
        const tracks = String(cs.gridTemplateColumns || '').split(' ').filter(Boolean).length || (grid.maxW ?? 12);
        const box = gridEl.getBoundingClientRect();
        const pad = px(cs.paddingLeft) + px(cs.paddingRight);
        this.resize = {
            i, el, side: edgeEl.dataset.leEdge, id: item.id,
            w0: grid.widthOf ? grid.widthOf(item) : (item.w ?? grid.maxW ?? 12),
            h0: grid.heightOf ? grid.heightOf(item) : (item.h ?? 1),
            left: el.getBoundingClientRect().left, top: el.getBoundingClientRect().top,
            gridW: box.width - pad, colGap: px(cs.columnGap), rowGap: px(cs.rowGap),
            rowH: px(cs.gridAutoRows) || el.getBoundingClientRect().height, tracks,
            span0: el.style.gridColumn, rows0: el.style.gridRow,
        };
        this.resize.w = this.resize.w0; this.resize.h = this.resize.h0;
        el.classList.add('le-resizing');
        this.onResizeMove = ev => this.resizeMove(ev);
        this.onResizeUp = () => this.resizeEnd(true);
        this.onResizeCancel = () => this.resizeEnd(false);
        document.addEventListener('pointermove', this.onResizeMove);
        document.addEventListener('pointerup', this.onResizeUp);
        document.addEventListener('pointercancel', this.onResizeCancel);
        edgeEl.setPointerCapture?.(e.pointerId);
    }
    resizeMove(e) {
        const r = this.resize;
        if(!r) return;
        e.preventDefault?.();
        const maxW = this.opts.grid.maxW ?? 12, maxH = this.opts.grid.maxH ?? 6;
        if(r.side !== 's') {
            const frac = (e.clientX - r.left + r.colGap) / (r.gridW + r.colGap);
            r.w = Math.max(1, Math.min(maxW, Math.round(frac * maxW)));
        }
        if(r.side !== 'e') {
            r.h = Math.max(1, Math.min(maxH, Math.round((e.clientY - r.top + r.rowGap) / (r.rowH + r.rowGap))));
        }
        // a preview of the new size; the list changes when the edge is let go
        r.el.style.gridColumn = `span ${Math.max(1, Math.min(r.tracks, Math.round(r.w / maxW * r.tracks)))}`;
        r.el.style.gridRow = `span ${r.h}`;
        r.el.style.setProperty('--row-span', String(r.h));
        const wVal = r.el.querySelector('[data-le-w-val]'), hVal = r.el.querySelector('[data-le-h-val]');
        if(wVal) wVal.textContent = `${r.w}/${maxW}`;
        if(hVal) hVal.textContent = `${r.h}×`;
    }
    resizeEnd(keep) {
        const r = this.resize;
        if(!r) return;
        this.resize = null;
        document.removeEventListener('pointermove', this.onResizeMove);
        document.removeEventListener('pointerup', this.onResizeUp);
        document.removeEventListener('pointercancel', this.onResizeCancel);
        r.el.classList.remove('le-resizing');
        if(!keep || (r.w === r.w0 && r.h === r.h0)) {
            r.el.style.gridColumn = r.span0;
            r.el.style.gridRow = r.rows0;
            r.el.style.setProperty('--row-span', String(r.h0));
            this.refresh();
            return;
        }
        let next = this.opts.list();
        if(r.w !== r.w0) next = editList(next, {w: [r.i, r.w - r.w0]}, this.opts.sizesOf, this.opts.grid);
        if(r.h !== r.h0) next = editList(next, {h: [r.i, r.h - r.h0]}, this.opts.sizesOf, this.opts.grid);
        this.opts.onChange(next);
        this.opts.announce?.(`${this.name(r.id)}: width ${r.w}/${this.opts.grid.maxW ?? 12}, height ${r.h} rows`);
    }

    cancelDrag() {
        if(!this.drag) return;
        clearTimeout(this.drag.timer);
        this.drag = null;
        document.removeEventListener('pointermove', this.onMove);
        document.removeEventListener('pointerup', this.onUp);
        document.removeEventListener('pointercancel', this.onCancel);
        this.mark();
    }

    // the drop place: the tile under the pointer, else the nearest one
    slotAt(x, y) {
        const tiles = this.tiles();
        let best = this.drag?.from ?? 0, bestDist = Infinity;
        tiles.forEach((el, i) => {
            const r = el.getBoundingClientRect();
            const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
            const dist = inside ? -1 : Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
            if(dist < bestDist) { bestDist = dist; best = i; }
        });
        return best;
    }

    edgeAt(x) {
        if(!this.opts.onDragEdge) return null;
        const r = this.container.getBoundingClientRect();
        if(!(r.width > 0)) return null;
        if(x <= r.left + EDGE) return 'left';
        if(x >= r.right - EDGE) return 'right';
        return null;
    }

    mark() {
        const d = this.drag;
        this.tiles().forEach((el, i) => {
            el.classList.toggle('le-dragging', !!d?.live && i === d.from);
            el.classList.toggle('le-drop', !!d?.live && d.moved && !d.edge && i === d.to && i !== d.from);
        });
        this.container.dataset.leEdge = d?.live && d.edge ? d.edge : '';
    }
}

export { editList, editLocked, LayoutEditor };
