// The poster morph: runs a navigation inside a View Transition where the browser has it, so the chosen card's poster grows into the series page and into the player, and shrinks back on the way out; elsewhere the new screen simply replaces the old one. Also puts back the scroll a visitor left on the home page.
import { pickSource, level, pointer } from './motion.js';

const seg = (route) => String((route && route.path) || '/').split('/').filter(Boolean)[0] || 'home';
const NAME = 'drama-poster';

/** Boxes that show a series' poster on a screen: named wrappers first, then any picture with the same file. */
function postersOf(root, id, poster) {
  if (!root || !id) return [];
  const key = CSS.escape(id);
  const out = new Set(root.querySelectorAll(`[data-series="${key}"] .card__poster, [data-series="${key}"][data-poster], [data-series="${key}"] [data-poster]`));
  const file = String(poster || '').split('/').pop();
  if (file) {
    for (const img of root.querySelectorAll(`img[src$="${CSS.escape(file)}"], img[src*="${CSS.escape(file)}"]`)) {
      const wrap = img.closest('.card__poster, .series__poster, .hero__poster, .hero__media, .bb-hero__frame, .feed__frame, [data-poster]') || img;
      if (!wrap.closest('.series__backdrop, .pl-backdrop, .hero__pick, [aria-hidden="true"] .hero__slide:not(.is-active)')) out.add(wrap);
    }
  }
  return [...out].filter((e) => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && (!e.closest('.hero__slide') || e.closest('.hero__slide.is-active')); });
}

function visible(list, near) {
  const view = { w: window.innerWidth, h: window.innerHeight };
  const i = pickSource(list.map((e) => e.getBoundingClientRect()), near, view);
  return i < 0 ? null : list[i];
}

/** The box that stands for a series on a screen; null when none is in view. */
function posterIn(root, route, id, poster, near) {
  if (seg(route) === 'watch') return visible([...root.querySelectorAll('.pl-stage')], null);
  if (seg(route) === 'series') return visible([...root.querySelectorAll('.series__poster')], null);
  return visible(postersOf(root, id, poster), near);
}

/** Draw the playing frame over the video before the player lets go of it, so the way back starts from a picture, not a black box. */
export function freezeVideo(root) {
  const v = root && root.querySelector('.pl-media video');
  if (!v || !v.videoWidth || v.readyState < 2) return;
  try {
    const c = document.createElement('canvas');
    const k = Math.min(1, 720 / v.videoWidth);
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    c.className = 'm-freeze';
    v.parentElement.append(c);
  } catch { /* no frame to draw: the poster stays */ }
}

const home = { known: false, y: 0, boxes: [], press: null, series: null };

/** Remember where the visitor was on the home page: the page scroll, and each row or feed scrolled inside it. */
export function rememberHome(root, seriesId) {
  home.known = true;
  home.y = window.scrollY;
  home.series = seriesId;
  home.press = performance.now() - pointer.pressT < 1500 ? { x: pointer.pressX, y: pointer.pressY } : null;
  home.boxes = [];
  const seen = {};
  for (const e of root.querySelectorAll('.rail__list, .home-feed, .feed, .feed__list, [data-scroll]')) {
    const k = e.classList[0] || e.tagName;
    const n = (seen[k] = (seen[k] == null ? -1 : seen[k]) + 1);
    if (e.scrollLeft || e.scrollTop) home.boxes.push([k, n, e.scrollLeft, e.scrollTop]);
  }
}
function restoreHome(root) {
  for (const [k, n, l, t] of home.boxes) {
    const e = root.querySelectorAll('.' + CSS.escape(k))[n];
    if (!e) continue;
    const b = e.style.scrollBehavior; e.style.scrollBehavior = 'auto';
    e.scrollLeft = l; e.scrollTop = t;
    e.style.scrollBehavior = b;
  }
  window.scrollTo({ left: 0, top: home.y, behavior: 'instant' });
}

/**
 * The router's swap hook. data gives a series' poster. Falls back to a plain swap without View Transitions, at calm or off, and for a
 * screen that renders itself again (an episode change, a new look). The new screen goes in within two frames, whatever the browser does.
 */
export function createSwap({ data }) {
  let live = null;
  return function swap(run, { from, to, how, sameScreen, outlet, el }) {
    const a = seg(from), b = seg(to);
    const old = outlet && outlet.firstElementChild;
    const back = b === 'home' && a !== 'home' && (how === 'popstate' ? home.known : (a === 'series' || a === 'watch') && !!home.series); // Back from any page, the footer's too
    if (old && a === 'home' && b !== 'home') rememberHome(old, (to.params && to.params.id) || null);
    const put = () => { run(); if (back) restoreHome(el); };
    const id = (to.params && to.params.id) || (from.params && from.params.id) || null;
    const s = id && data.series(id);
    if (!old || old === el || sameScreen || how === 'start' || (to.query && to.query.welcome) // the unlock has its own picture
       || typeof document.startViewTransition !== 'function' || level() !== 'full' || document.hidden || document.documentElement.classList.contains('m-opening')) { put(); return undefined; }
    if (live) { try { live.skipTransition(); } catch { /* done */ } }
    const same = !!s && (!from.params || !from.params.id || !to.params || !to.params.id || from.params.id === to.params.id);
    const src = same ? posterIn(old, from, id, s.poster, a === 'home' ? { x: pointer.pressX, y: pointer.pressY } : null) : null;
    let dst = null;
    if (src) src.style.viewTransitionName = NAME;
    return new Promise((resolve) => {
      let done = false;
      const go = () => {
        if (done) return;
        done = true;
        if (src) src.style.viewTransitionName = '';
        put();
        dst = src ? posterIn(el, to, id, s.poster, back ? home.press : null) : null;
        if (dst) dst.style.viewTransitionName = NAME;
        resolve();
      };
      const late = setTimeout(go, 120); // never hold a navigation for the capture
      let vt = null;
      try { vt = document.startViewTransition(go); } catch { go(); }
      if (!vt) return;
      live = vt;
      vt.ready.catch(() => {});
      vt.updateCallbackDone.catch(() => {});
      vt.finished.catch(() => {}).then(() => { clearTimeout(late); if (dst) dst.style.viewTransitionName = ''; if (live === vt) live = null; });
    });
  };
}
