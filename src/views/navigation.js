// @ts-check
//
// In-app overlay dismissal and page history stack (used by Android Back
// navigation and browser history integration).
//

import { xf } from '../functions.js';

const MAX_STACK = 32;
/** @type {string[]} */
const pageStack = ['home'];
let currentPage = 'home';
let navigatingBack = false;
let started = false;

/**
 * Dismiss the topmost open overlay (dialog, riding menu, fullscreen chart/map,
 * layout editor, or app fullscreen). Returns true if something was closed.
 * @returns {boolean}
 */
function closeTopOverlay() {
    if(typeof document === 'undefined') return false;

    const dialogs = [...document.querySelectorAll('dialog[open]')];
    if(dialogs.length > 0) {
        const top = /** @type {HTMLDialogElement} */ (dialogs[dialogs.length - 1]);
        const ant = top.closest('ant-device-request');
        if(ant) {
            xf.dispatch('ant:search:cancel');
        } else if(typeof top.close === 'function') {
            top.close();
        } else {
            top.removeAttribute('open');
        }
        return true;
    }

    const menuBar = /** @type {any} */ (document.querySelector('app-bar[data-menu-open]'));
    if(menuBar) {
        if(typeof menuBar.closeMenu === 'function') menuBar.closeMenu();
        else menuBar.removeAttribute('data-menu-open');
        return true;
    }

    const fullChart = /** @type {any} */ (document.querySelector('ride-chart.is-full'));
    if(fullChart && typeof fullChart.exitFull === 'function') {
        fullChart.exitFull();
        return true;
    }

    const fullMap = /** @type {any} */ (document.querySelector('route-map.is-full'));
    if(fullMap && typeof fullMap.exitFull === 'function') {
        fullMap.exitFull();
        return true;
    }

    const editingScreens = /** @type {any} */ (document.querySelector('ride-screens.is-editing'));
    if(editingScreens) {
        if(typeof editingScreens.cancel === 'function') editingScreens.cancel();
        else if(typeof editingScreens.done === 'function') editingScreens.done();
        return true;
    }

    if(document.body?.classList.contains('is-app-full')) {
        const fsBtn = /** @type {HTMLElement | null} */ (document.querySelector('[data-app-fullscreen]'));
        if(fsBtn) fsBtn.click();
        else document.body.classList.remove('is-app-full');
        return true;
    }

    return false;
}

/**
 * Step back: close topmost overlay if one is open, otherwise pop the page
 * stack, or return to 'home' if not at root. Returns true if handled.
 * @returns {boolean}
 */
function navigateBack() {
    if(closeTopOverlay()) return true;
    if(pageStack.length > 1) {
        pageStack.pop();
        const prev = pageStack[pageStack.length - 1];
        navigatingBack = true;
        xf.dispatch('ui:page-set', prev);
        return true;
    }
    if(currentPage && currentPage !== 'home') {
        navigatingBack = true;
        pageStack.length = 0;
        pageStack.push('home');
        xf.dispatch('ui:page-set', 'home');
        return true;
    }
    return false;
}

function startNavigation() {
    if(started) return;
    started = true;
    xf.sub('db:page', page => {
        if(!page) return;
        currentPage = page;
        if(navigatingBack) {
            navigatingBack = false;
            return;
        }
        if(pageStack[pageStack.length - 1] !== page) {
            pageStack.push(page);
            if(pageStack.length > MAX_STACK) pageStack.shift();
        }
    });
    if(typeof window !== 'undefined') {
        window.addEventListener('soigneur:back', e => {
            if(navigateBack()) e.preventDefault();
        });
    }
}

export { closeTopOverlay, navigateBack, startNavigation };
