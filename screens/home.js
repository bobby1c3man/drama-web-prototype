// Home dispatcher: reads ctx.layout.home, loads ./home/<layout>.js (rows, feed, wall, or billboard), retries a failed import, falls back to rows when that module is missing (then the Reload message), puts the marketing part above the footer, and re-renders when a resize crosses the 768 px line into another layout.
import { h, ensureStyle } from '../core/ui.js';
import { header, footer as siteFooter, card } from './chrome.js';
import { marketing } from './home/marketing.js';
import { retry, retryUrl } from '../core/shell.js';
import { failureView } from './_placeholder.js';

const LAYOUTS = ['rows', 'feed', 'wall', 'billboard'];
const WIDE = '(min-width: 768px)';

/** What every layout puts at its end: the marketing part (how it works, the plans, the app, and questions), then the site footer. */
function footer(ctx) {
  let mk = null;
  try { mk = marketing(ctx); } catch (e) { console.error('[home] marketing failed', e); }
  return h('div', { class: 'home-end' }, mk, siteFooter(ctx));
}

/**
 * The feed (midnight on phones) snaps one series per screen. Past the top of its last screen it scrolls freely, so the
 * grid, the marketing part, and the footer read as one page. Returns a cleanup.
 */
function freeTail(root) {
  const scroller = root.querySelector('.feed__scroller');
  const tail = root.querySelector('.feed__end');
  if (!scroller || !tail) return () => {};
  const on = () => scroller.classList.toggle('is-tail', scroller.scrollTop >= tail.offsetTop - 2);
  scroller.addEventListener('scroll', on, { passive: true });
  on();
  return () => scroller.removeEventListener('scroll', on);
}

let releaseTail = null;
let active = null; // {mod, name, el}
let mql = null;
let onMedia = null;

/** ctx.layout from core-ext, or the stand-in the wave 2 contract gives until it exists. */
function layoutOf(ctx) {
  return ctx.layout || { home: ctx.homeLayout || 'rows', phonePlayer: 'immersive', deskPlayer: 'split', lockMark: 'max', appAtLock: false };
}

function wanted(ctx) {
  const q = ctx.query && ctx.query.home; // presenter override: #/?home=feed
  if (LAYOUTS.includes(q)) return q;
  const name = layoutOf(ctx).home;
  return LAYOUTS.includes(name) ? name : 'rows';
}

function styleReady(link) {
  if (!link || link.sheet) return Promise.resolve();
  return new Promise((res) => {
    const done = () => res();
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    setTimeout(done, 1500);
  });
}

let busts = 0; // a retried import needs a new address: the browser keeps a failed import for its address

/** Import a layout module, retried up to 3 times; null when it still fails or has no default render(). */
async function loadLayout(name) {
  try {
    const mod = await retry((attempt) => import(retryUrl(`./home/${name}.js`, attempt ? (busts += 1) : 0)), { timeout: 15000 });
    if (mod && typeof mod.default === 'function') return mod;
    console.warn(`[home] ./home/${name}.js has no default render(); showing rows`);
  } catch (e) {
    console.warn(`[home] ./home/${name}.js not loaded; showing rows:`, e.message);
  }
  return null;
}

export default {
  pattern: '/',
  async render(ctx) {
    await Promise.all([styleReady(ensureStyle('styles/screens/chrome.css')), styleReady(ensureStyle('styles/screens/home.css')), styleReady(ensureStyle('styles/screens/marketing.css'))]);
    if (typeof document !== 'undefined') document.title = 'Drama: short series';
    const name = wanted(ctx);
    let mod = await loadLayout(name);
    let used = name;
    if (!mod && name !== 'rows') { mod = await loadLayout('rows'); used = 'rows'; }
    if (!mod) {
      active = null;
      return failureView('home layout ' + name);
    }
    let inner;
    try {
      inner = await mod.default(ctx, { header, footer, card });
    } catch (e) {
      console.error(`[home] ${used} render failed`, e);
      if (used !== 'rows') {
        const rows = await loadLayout('rows');
        if (rows) { mod = rows; used = 'rows'; inner = await rows.default(ctx, { header, footer, card }); }
      }
      if (!inner) throw e;
    }
    active = { mod, name, used };
    // The marketing part holds the plans, their terms, and the questions: the older band inside the layouts would repeat them.
    if (inner && inner.querySelector('.mk')) inner.querySelectorAll('.max-band').forEach((el) => el.remove());
    return h('div', { class: ['home', 'home--' + used], dataset: { layout: used, requested: name } }, inner);
  },

  mount(el, ctx) {
    releaseTail = freeTail(el);
    if (active && typeof active.mod.mount === 'function') {
      try { active.mod.mount(el.firstElementChild || el, ctx); } catch (e) { console.error('[home] mount failed', e); }
    }
    // A resize across 768 px can change the home (midnight: feed on phones, wall on desktop). Re-render only then.
    if (typeof matchMedia === 'function' && !(ctx.query && ctx.query.home)) {
      mql = matchMedia(WIDE);
      onMedia = async () => {
        const requested = active && active.name;
        let next = requested;
        try {
          const v = await import('../core/variants.js');
          const st = ctx.state.get();
          if (typeof v.layoutFor === 'function') next = v.layoutFor(st.variant, window.innerWidth);
        } catch { /* keep the current layout */ }
        if (next && next !== requested) ctx.navigate(ctx.path || '/', { replace: true });
      };
      mql.addEventListener('change', onMedia);
    }
  },

  unmount() {
    if (releaseTail) { releaseTail(); releaseTail = null; }
    if (mql && onMedia) mql.removeEventListener('change', onMedia);
    mql = null; onMedia = null;
    if (active && typeof active.mod.unmount === 'function') {
      try { active.mod.unmount(); } catch (e) { console.error('[home] unmount failed', e); }
    }
    active = null;
  },
};
