// The opening title: decides who sees it (the first plain home visit of a session, per look, at full motion), gets the look's opener ready beside the page's own loading, plays it over the ready page, and leaves on any press, key, or scroll. Also the Drama logo as strokes, for looks that draw it.
import { h } from './ui.js';

/** Who sees the opening: a plain home visit, once per session and look, at full motion; never an ad entry, a deep link, a compare frame, or a republish. */
export function openerWanted({ path = '/', level = 'full', seen = false, ad = false, framed = false, restored = false } = {}) {
  return path === '/' && level === 'full' && !seen && !ad && !framed && !restored;
}

const KEY = 'drama-opening'; // not a drama-proto- key: a fresh ad visit does not bring the opening back
const read = () => { try { return (sessionStorage.getItem(KEY) || '').split(','); } catch { return memory; } };
let memory = [];
export const openingSeen = (look) => read().includes(look);
export function markOpening(look) {
  memory = [...new Set([...read(), look])].filter(Boolean);
  try { sessionStorage.setItem(KEY, memory.join(',')); } catch { /* memory only */ }
}

// The logo's own strokes (assets/brand/logo.svg), so a look can draw them on.
export const LOGO = {
  viewBox: '-20 60 1960 720',
  d: 'M225 362C160 300 160 200 240 150C320 100 440 120 500 200C570 290 640 420 635 510C630 620 520 700 410 695C330 690 280 670 230 640C180 600 140 572 105 575C55 578 30 615 37 645C45 690 110 700 160 670C220 635 250 580 290 510C360 380 420 230 520 150C600 95 720 100 765 180C810 262 728 358 636 424C556 482 480 535 435 578',
  rama: ['M749 709L749 471M749 561C749 502 789 465 844 465L892 465', 'M940 518C950 481 982 465 1027 465C1078 465 1107 494 1107 545L1107 709M1107 593L1019 593C958 593 929 619 929 654C929 691 958 712 1001 712C1056 712 1107 683 1107 635', 'M1239 709L1239 471M1239 540C1239 487 1279 465 1332 465C1385 465 1412 492 1412 545L1412 709M1412 540C1412 487 1454 465 1504 465C1557 465 1584 492 1584 545L1584 709', 'M1708 518C1719 481 1751 465 1796 465C1846 465 1875 494 1875 545L1875 709M1875 593L1788 593C1727 593 1698 619 1698 654C1698 691 1727 712 1769 712C1825 712 1875 683 1875 635'],
};

/** The logo as an SVG of strokes: { el, d, rama: [paths], draw(k) } with draw(0 to 1) writing the D first and then each letter. */
export function logoStrokes({ width = 300, color = 'currentColor', stroke = 55, className = '' } = {}) {
  const line = (d) => h('path', { d, fill: 'none', stroke: color, 'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: '1' });
  const d = line(LOGO.d);
  const rama = LOGO.rama.map(line);
  const el = h('svg', { class: className, viewBox: LOGO.viewBox, width, height: Math.round((width * 720) / 1960), 'aria-hidden': 'true', focusable: 'false' }, d, rama);
  const put = (p, k) => { p.style.strokeDasharray = '1 1.2'; p.style.strokeDashoffset = String(1.0001 - k); p.style.visibility = k <= 0 ? 'hidden' : 'visible'; };
  return {
    el, d, rama,
    draw(k) {
      put(d, Math.min(1, k / 0.66));
      rama.forEach((p, i) => put(p, Math.min(1, Math.max(0, (k - 0.56 - i * 0.09) / 0.17))));
    },
  };
}

/** Load what the look's opener needs, beside the page's own loading. Resolves to a play() function, or null when there is none to play. */
export async function prepareOpener({ look, force = false }) {
  const { motion, motionStyle, level } = await import('./motion.js');
  if (level() !== 'full') return null;
  const [mod, styled] = await Promise.all([motion.loadLook(look), motionStyle()]);
  if (!styled || !mod || !mod.opener || typeof mod.opener.play !== 'function') return null;
  if (!force && openingSeen(look)) return null;
  return () => { markOpening(look); return playOpener(mod, motion); };
}

const LIMIT = 2400; // ms, whatever the look does

/** Play it over the page. Resolves when it has left. The page underneath is ready the whole time; the first press only skips. */
export function playOpener(mod, motion) {
  const ac = new AbortController();
  const root = h('div', { class: 'm-open', 'aria-hidden': 'true', dataset: { look: mod.id } });
  const html = document.documentElement;
  let openPage = null;
  motion.opening = new Promise((r) => { openPage = r; });
  document.body.append(root);
  html.classList.add('m-opening');
  return new Promise((resolve) => {
    let over = false;
    let run = null;
    const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
    const leave = (fast) => {
      if (over) return;
      over = true;
      clearTimeout(cap);
      for (const t of EVENTS) removeEventListener(t, skip, true);
      root.classList.add('is-leaving');
      html.classList.remove('m-opening');
      openPage(); motion.opening = null;
      const gone = () => { ac.abort(); root.remove(); resolve(); };
      if (fast && typeof root.animate === 'function') { root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }); setTimeout(gone, 210); } else gone();
    };
    const skip = () => { try { if (run && run.skip) run.skip(); } catch { /* it left */ } leave(true); };
    for (const t of EVENTS) addEventListener(t, skip, { capture: true, passive: true });
    const cap = setTimeout(() => leave(true), LIMIT);
    try {
      run = mod.opener.play(root, { ...motion.api(ac.signal, {}), reveal: motion.reveal, uncover: () => { root.classList.add('is-leaving'); openPage(); } });
      Promise.resolve(run && run.finished).then(() => leave(false), (e) => { console.warn('[opening] stopped:', e); leave(true); });
    } catch (e) { console.warn('[opening] stopped:', e); leave(true); }
  });
}
