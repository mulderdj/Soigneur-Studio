// @ts-check
//
// The signed-in account's role on this device. A coach account follows its
// athletes: no Ride page (no riding, sensors or ride controls), the Feed,
// Plan and Progress show the athletes, and the rider pill moves from the Ride
// page's header into the header of the page on screen.
//
//   isCoach()      the current rider is signed in with a coach account
//   startRole()    once at start: applies the role and keeps it up to date
//   applyRole()    after signing in or out
//
// CSS hides what a coach doesn't use under body.role-coach.
//

import { xf } from '../functions.js';
import { riders } from '../riders.js';
import { api } from '../account/api.js';

const TRAINING_PAGES = new Set(['training', 'plan', 'progress']);
let page = null;
// the page on screen (the last one announced, else the one shown)
const pageNow = () => page ?? document.querySelector('.page.active')?.getAttribute('page') ?? null;

function isCoach() {
    const a = riders.current()?.account;
    return !!a?.token && a.role === 'coach';
}

// the rider pill: in the Ride page's header for riders, in the header of the
// Training page on screen for a coach
function placeRiderMenu() {
    const menu = document.getElementById('rider-menu');
    if(!menu) return;
    let slot = null;
    if(isCoach()) {
        const shown = TRAINING_PAGES.has(pageNow()) ? pageNow() : 'training';
        slot = document.querySelector(`.page[page="${shown}"] [data-rider-slot]`);
        // the Training pages are loaded when first shown: place it once they are
        if(!slot && !customElements.get('training-page')) {
            customElements.whenDefined('training-page').then(() => requestAnimationFrame(placeRiderMenu));
            return;
        }
    } else {
        slot = document.querySelector('#home-page .ride__header');
    }
    if(!slot || menu.parentElement === slot) return;
    if(slot.matches('.ride__header')) slot.prepend(menu);
    else slot.append(menu);
}

function applyRole() {
    const coach = isCoach();
    document.body.classList.toggle('role-coach', coach);
    // no Ride page for a coach: the Feed instead
    if(coach && pageNow() === 'home') setTimeout(() => xf.dispatch('ui:page-set', 'training'), 0);
    placeRiderMenu();
}

// the role on the server may have changed (an admin made this account a coach)
async function refreshRole() {
    const r = riders.current();
    if(!r?.account?.token) return;
    try {
        const {user} = await api.get('/me');
        if(user?.role && user.role !== r.account.role) {
            riders.updateAccount(r.id, {role: user.role});
            applyRole();
        }
    } catch(e) { /* offline or signed out: keep the stored role */ }
}

function startRole() {
    xf.sub('db:page', p => {
        page = p;
        if(isCoach() && p === 'home') { setTimeout(() => xf.dispatch('ui:page-set', 'training'), 0); return; }
        placeRiderMenu();
    });
    window.addEventListener('account:signed-out', () => applyRole());
    applyRole();
    refreshRole();
}

export { isCoach, startRole, applyRole };
