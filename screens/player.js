// The player screen at /watch/:id/:ep: picks the layout (on phones immersive or page; on desktop split or column), keeps one live player across episode changes of the same series and look, and rebuilds it without losing the playing episode when the look changes.
import { h, ensureStyle } from '../core/ui.js';
import { PlayerView } from './player/view.js';
import * as L from './player/logic.js';

// The player on screen, kept across renders of the same series and look. unmount() releases it for teardown on the next task;
// a /watch render claims it back first, even one that starts after a few microtasks (a lazy screen awaiting its module).
const keeper = L.createKeeper({ dispose: (view) => { if (!view.destroyed) view.destroy(); } });
let chromePromise = null;

/** screens/chrome.js (header and footer), or {} so the player falls back to a plain header. */
function loadChrome() {
  if (!chromePromise) {
    chromePromise = import('./chrome.js').catch((e) => {
      console.warn('[player] chrome.js did not load, using a plain header:', e.message);
      return {};
    });
  }
  return chromePromise;
}
loadChrome(); // start early so a rebuild rarely waits on it

/** Resolve once a linked stylesheet has loaded (or after a short wait): the first frame is then styled and measurable. */
function styleLoaded(link, ms = 1500) {
  if (!link || link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(done, ms);
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
  });
}

export default {
  pattern: '/watch/:id/:ep',

  async render(ctx) {
    const css = [ensureStyle('styles/screens/player.css'), ensureStyle('styles/screens/episodes.css')];
    const prev = keeper.claim(); // this render decides what happens to it (before any await)

    const series = ctx.data.series(ctx.params.id);
    const total = series ? ctx.data.totalEpisodes(series) : 0;
    if (!series || !total) {
      if (prev) keeper.drop(prev);
      ctx.navigate('/', { replace: true });
      return h('div');
    }
    const ep = Number(ctx.params.ep);
    if (!Number.isInteger(ep) || ep < 1 || ep > total) {
      const fixed = Math.min(Math.max(1, Math.floor(ep) || 1), total);
      ctx.navigate(L.epPath(series.id, fixed), { replace: true }); // its own render reuses or replaces prev
      return h('div');
    }

    const layout = L.layoutOf(ctx);
    const mode = L.playerMode(layout, ctx.ui.isDesktop());
    const sig = L.signature({ seriesId: series.id, mode, lockMark: layout.lockMark, appAtLock: layout.appAtLock, variant: ctx.variant && ctx.variant.id });

    if (prev && !prev.destroyed && prev.sig === sig) {
      prev.reuse(ctx);
      return prev.el;
    }

    let handoff = null;
    if (prev && !prev.destroyed) {
      handoff = prev.handoffState();
      const same = handoff.seriesId === series.id && handoff.ep === ep;
      prev.destroy({ keepMedia: same });
      if (!same) handoff = null;
    }
    if (prev) keeper.drop(prev);
    const [chrome] = await Promise.all([mode === 'immersive' ? {} : loadChrome(), ...css.map((l) => styleLoaded(l))]);
    const view = new PlayerView(ctx, { mode, sig, chrome, handoff });
    keeper.set(view);
    return view.el;
  },

  mount(el, ctx) {
    const v = keeper.get();
    if (v && v.el === el) v.mount(ctx);
  },

  unmount() {
    const v = keeper.get();
    if (!v) return;
    v.beforeDetach();
    keeper.release(); // the router renders the next route right after this call: a player render claims it back, any other screen lets the teardown run
  },
};
